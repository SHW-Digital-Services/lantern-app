import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { stripeRequest } from '@/lib/stripe';

type PlanInput = {
  id?: unknown;
  action?: unknown;
  title?: unknown;
  cityId?: unknown;
  planType?: unknown;
  neighborhood?: unknown;
  exactSpot?: unknown;
  startsAtLabel?: unknown;
  maxSpots?: unknown;
  isSoberFriendly?: unknown;
  accessibilityNote?: unknown;
  ticketPricePence?: unknown;
};

const CITY_IDS = new Set(['manchester', 'london', 'bristol', 'southampton', 'edinburgh', 'dublin', 'llangollen']);

function jsonError(error: string, status: number) {
  return NextResponse.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } });
}

function validText(value: unknown, maxLength: number) {
  return typeof value === 'string' && value.trim().length > 0 && value.trim().length <= maxLength;
}

function getServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false } });
}

async function getPlanHostingAccess(service: NonNullable<ReturnType<typeof getServiceClient>>, userId: string, email?: string) {
  const [{ data: membership, error: membershipError }, { data: staff, error: staffError }] = await Promise.all([
    service.from('supporter_memberships').select('status,current_period_end').eq('user_id', userId).maybeSingle(),
    service.from('crm_staff').select('role').eq('user_id', userId).maybeSingle(),
  ]);
  if (membershipError || staffError) {
    console.error('Could not verify premium plan hosting access.', membershipError?.message ?? staffError?.message);
    return { allowed: false, error: true };
  }

  const isSupporter = Boolean(
    membership &&
    ['active', 'trialing'].includes(membership.status) &&
    new Date(membership.current_period_end) > new Date()
  );
  const bootstrapAdmins = (process.env.LANTERN_CRM_ADMIN_EMAILS ?? '')
    .split(',')
    .map((adminEmail) => adminEmail.trim().toLowerCase())
    .filter(Boolean);
  const isStaffOrAdmin = ['admin', 'staff'].includes(staff?.role ?? '') ||
    Boolean(email && bootstrapAdmins.includes(email.toLowerCase()));
  return { allowed: isSupporter || isStaffOrAdmin, error: false };
}

export async function GET() {
  const authClient = await createSupabaseServerClient();
  if (!authClient) return jsonError('Lantern is not configured.', 503);
  const { data: { user } } = await authClient.auth.getUser();
  if (!user) return jsonError('Sign in to check plan access.', 401);

  const service = getServiceClient();
  if (!service) return jsonError('Plan management is not configured.', 503);
  const access = await getPlanHostingAccess(service, user.id, user.email);
  if (access.error) return jsonError('Could not verify premium plan access.', 500);
  return NextResponse.json({ canHostPremiumPlans: access.allowed }, {
    headers: { 'Cache-Control': 'no-store' },
  });
}

export async function POST(request: Request) {
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) return jsonError('Cross-site request rejected.', 403);

  const authClient = await createSupabaseServerClient();
  if (!authClient) return jsonError('Lantern is not configured.', 503);
  const { data: { user } } = await authClient.auth.getUser();
  if (!user) return jsonError('Sign in to manage your plans.', 401);

  const service = getServiceClient();
  if (!service) return jsonError('Plan management is not configured.', 503);

  let body: PlanInput;
  try {
    body = await request.json() as PlanInput;
  } catch {
    return jsonError('Invalid request body.', 400);
  }

  if (body.action === 'create') {
    if (!validText(body.title, 160) || !validText(body.cityId, 40) ||
        !CITY_IDS.has(String(body.cityId)) ||
        !['micro_meetup', 'walk_in_buddy'].includes(String(body.planType)) ||
        !validText(body.neighborhood, 160) || !validText(body.exactSpot, 300) ||
        !validText(body.startsAtLabel, 120) ||
        !Number.isInteger(body.maxSpots) || Number(body.maxSpots) < 2 || Number(body.maxSpots) > 8 ||
        typeof body.isSoberFriendly !== 'boolean' ||
        typeof body.accessibilityNote !== 'string' || body.accessibilityNote.length > 300 ||
        !(body.ticketPricePence === null ||
          (Number.isInteger(body.ticketPricePence) && Number(body.ticketPricePence) >= 30 && Number(body.ticketPricePence) <= 1_000_000))) {
      return jsonError('Check the plan details and try again.', 400);
    }

    const isFreeBuddyRequest = body.planType === 'walk_in_buddy' && body.ticketPricePence === null;
    if (!isFreeBuddyRequest) {
      const access = await getPlanHostingAccess(service, user.id, user.email);
      if (access.error) return jsonError('Could not verify premium plan access.', 500);
      if (!access.allowed) {
        return jsonError('An active Supporter membership or CRM staff/admin access is required to host this plan.', 403);
      }
    }

    const { data: plan, error } = await service.from('plans').insert({
      city_id: String(body.cityId),
      host_id: user.id,
      host_name: user.user_metadata?.display_name || user.email?.split('@')[0] || 'Member',
      host_pronouns: user.user_metadata?.pronouns || 'they/them',
      plan_type: body.planType,
      title: String(body.title).trim(),
      neighborhood: String(body.neighborhood).trim(),
      exact_meeting_spot: String(body.exactSpot).trim(),
      starts_at_label: String(body.startsAtLabel).trim(),
      max_spots: Number(body.maxSpots),
      is_sober_friendly: body.isSoberFriendly,
      accessibility_note: String(body.accessibilityNote).trim(),
      ticket_price_pence: body.ticketPricePence,
      moderation_status: 'pending',
    }).select().single();
    if (error) {
      console.error('Could not submit a plan for review.', error.message);
      return jsonError('Could not submit this plan for review.', 500);
    }
    return NextResponse.json({ plan });
  }

  if (typeof body.id !== 'string') return jsonError('Choose a plan to manage.', 400);

  const { data: plan, error: planError } = await service.from('plans')
    .select('id,host_id,host_cancelled_at,plan_type,ticket_price_pence')
    .eq('id', body.id)
    .maybeSingle();
  if (planError) return jsonError('Could not load this plan.', 500);
  if (!plan || plan.host_id !== user.id) return jsonError('This plan does not belong to your account.', 404);

  if (body.action === 'cancel') {
    const now = new Date().toISOString();
    const { error: cancelError } = await service.from('plans').update({
      host_cancelled_at: plan.host_cancelled_at ?? now,
      moderation_status: 'pending',
      moderation_note: null,
      moderated_by: null,
      moderated_at: null,
    }).eq('id', plan.id);
    if (cancelError) return jsonError('Could not cancel this plan.', 500);

    const { data: payments, error: paymentsError } = await service.from('crm_payments')
      .select('id,status,stripe_payment_intent_id,stripe_checkout_session_id,plan_id,user_id')
      .eq('plan_id', plan.id)
      .in('status', ['pending', 'paid', 'refund_pending', 'partially_refunded']);
    if (paymentsError) return jsonError('The plan was cancelled, but its payment records could not be checked. Contact Lantern staff before taking further action.', 502);

    let refundsNeedAttention = false;
    for (const payment of payments ?? []) {
      if (payment.status === 'pending') {
        if (!payment.stripe_checkout_session_id) {
          refundsNeedAttention = true;
          continue;
        }
        try {
          const session = await stripeRequest<{ status?: string }>(
            `checkout/sessions/${encodeURIComponent(payment.stripe_checkout_session_id)}`,
            undefined,
            'GET'
          );
          if (session.status === 'open') {
            await stripeRequest(`checkout/sessions/${encodeURIComponent(payment.stripe_checkout_session_id)}/expire`);
          } else if (session.status === 'complete') {
            refundsNeedAttention = true;
            continue;
          } else if (session.status !== 'expired') {
            refundsNeedAttention = true;
            continue;
          }
          const { error: expiryUpdateError } = await service.from('crm_payments')
            .update({ status: 'expired', updated_at: new Date().toISOString() })
            .eq('id', payment.id);
          if (expiryUpdateError) {
            console.error('Could not update an expired plan checkout record.', expiryUpdateError.message);
            refundsNeedAttention = true;
          }
        } catch (error) {
          console.error('Could not expire a cancelled plan checkout session.', error);
          refundsNeedAttention = true;
        }
        continue;
      }

      if (payment.status === 'partially_refunded') {
        refundsNeedAttention = true;
        continue;
      }

      if (!payment.stripe_payment_intent_id || !process.env.STRIPE_SECRET_KEY) {
        refundsNeedAttention = true;
        continue;
      }

      try {
        const refund = await stripeRequest<{ status?: string }>(
          'refunds',
          new URLSearchParams({ payment_intent: payment.stripe_payment_intent_id }),
          'POST',
          `crm-payment-refund-${payment.id}`
        );
        const status = refund.status === 'succeeded' ? 'refunded' : 'refund_pending';
        const { error: refundUpdateError } = await service.from('crm_payments').update({
          status,
          refunded_at: status === 'refunded' ? new Date().toISOString() : null,
          updated_at: new Date().toISOString(),
        }).eq('id', payment.id);
        if (refundUpdateError) {
          console.error('Stripe accepted a plan cancellation refund, but the payment record was not updated.', refundUpdateError.message);
          refundsNeedAttention = true;
        } else if (status === 'refunded') {
          const { error: attendeeError } = await service.from('plan_attendees').delete()
            .match({ plan_id: plan.id, user_id: payment.user_id });
          if (attendeeError) {
            console.error('Could not release a refunded plan ticket during cancellation.', attendeeError.message);
            refundsNeedAttention = true;
          }
        } else {
          refundsNeedAttention = true;
        }
      } catch (error) {
        console.error('Could not refund a cancelled plan ticket.', error);
        const { error: pendingUpdateError } = await service.from('crm_payments').update({
          status: 'refund_pending',
          updated_at: new Date().toISOString(),
        }).eq('id', payment.id);
        if (pendingUpdateError) console.error('Could not mark a cancelled ticket refund as pending.', pendingUpdateError.message);
        refundsNeedAttention = true;
      }
    }

    return NextResponse.json({ ok: true, refundsNeedAttention });
  }

  if (body.action !== 'update') return jsonError('Choose a valid plan action.', 400);
  if (!validText(body.title, 160) || !validText(body.cityId, 40) ||
      !CITY_IDS.has(String(body.cityId)) ||
      !['micro_meetup', 'walk_in_buddy'].includes(String(body.planType)) ||
      !validText(body.neighborhood, 160) || !validText(body.exactSpot, 300) ||
      !validText(body.startsAtLabel, 120) ||
      !Number.isInteger(body.maxSpots) || Number(body.maxSpots) < 2 || Number(body.maxSpots) > 8 ||
      typeof body.isSoberFriendly !== 'boolean' ||
      typeof body.accessibilityNote !== 'string' || body.accessibilityNote.length > 300 ||
      !(body.ticketPricePence === null ||
        (Number.isInteger(body.ticketPricePence) && Number(body.ticketPricePence) >= 30 && Number(body.ticketPricePence) <= 1_000_000))) {
    return jsonError('Check the plan details and try again.', 400);
  }

  const isFreeBuddyEdit = plan.plan_type === 'walk_in_buddy' &&
    plan.ticket_price_pence === null &&
    body.planType === 'walk_in_buddy' &&
    body.ticketPricePence === null;
  const access = isFreeBuddyEdit
    ? { allowed: false, error: false }
    : await getPlanHostingAccess(service, user.id, user.email);
  if (access.error) return jsonError('Could not verify premium plan access.', 500);
  if (!access.allowed && !isFreeBuddyEdit && (
    plan.plan_type !== 'walk_in_buddy' ||
    plan.ticket_price_pence !== null ||
    body.planType !== 'walk_in_buddy' ||
    body.ticketPricePence !== null
  )) {
    return jsonError('An active Supporter membership or CRM staff/admin access is required to edit hosted plans.', 403);
  }
  if (plan.host_cancelled_at) return jsonError('Cancelled plans cannot be edited.', 409);

  const { data: outstandingPayments, error: paymentCheckError } = await service.from('crm_payments')
    .select('id')
    .eq('plan_id', plan.id)
    .in('status', ['pending', 'paid', 'refund_pending', 'partially_refunded'])
    .limit(1);
  if (paymentCheckError) return jsonError('Could not check the plan’s payment history.', 500);
  if (outstandingPayments?.length) {
    return jsonError('This plan has ticket checkout or payment activity and cannot be edited. Cancel it to safely stop ticket sales and process refunds.', 409);
  }
  const { count: attendeeCount, error: attendeeCheckError } = await service.from('plan_attendees')
    .select('user_id', { count: 'exact', head: true })
    .eq('plan_id', plan.id);
  if (attendeeCheckError) return jsonError('Could not check the plan’s reservations.', 500);
  if ((attendeeCount ?? 0) > 0) {
    return jsonError('This plan already has reservations and cannot be edited. Cancel it and create a new plan for the changes.', 409);
  }

  const { data, error } = await service.from('plans').update({
    title: String(body.title).trim(),
    city_id: String(body.cityId),
    plan_type: body.planType,
    neighborhood: String(body.neighborhood).trim(),
    exact_meeting_spot: String(body.exactSpot).trim(),
    starts_at_label: String(body.startsAtLabel).trim(),
    max_spots: Number(body.maxSpots),
    is_sober_friendly: body.isSoberFriendly,
    accessibility_note: String(body.accessibilityNote).trim(),
    ticket_price_pence: body.ticketPricePence,
    moderation_status: 'pending',
    moderation_note: null,
    moderated_by: null,
    moderated_at: null,
  }).eq('id', plan.id).eq('host_id', user.id).select().single();
  if (error) return jsonError('Could not update this plan.', 500);

  return NextResponse.json({ plan: data });
}
