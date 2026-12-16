import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { stripeErrorMessage, stripeRequest } from '@/lib/stripe';

function jsonError(error: string, status: number) {
  return NextResponse.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request: Request) {
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) return jsonError('Cross-site request rejected.', 403);

  const authClient = await createSupabaseServerClient();
  if (!authClient) return jsonError('Lantern is not configured.', 503);
  const { data: { user } } = await authClient.auth.getUser();
  if (!user) return jsonError('Sign in before booking a paid event.', 401);

  const serviceUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceUrl || !serviceKey || !process.env.STRIPE_SECRET_KEY || !process.env.STRIPE_WEBHOOK_SECRET) {
    return jsonError('Paid event checkout is not configured yet.', 503);
  }

  let planId: string;
  try {
    const body = await request.json() as { planId?: unknown };
    if (typeof body.planId !== 'string') return jsonError('Choose a paid event.', 400);
    planId = body.planId;
  } catch {
    return jsonError('Invalid request body.', 400);
  }

  const service = createClient(serviceUrl, serviceKey, { auth: { persistSession: false } });
  const { data: plan, error: planError } = await service.from('plans')
    .select('id,host_id,title,moderation_status,host_cancelled_at,ticket_price_pence,max_spots')
    .eq('id', planId)
    .maybeSingle();
  if (planError) return jsonError('Could not load this event.', 500);
  if (!plan || plan.moderation_status !== 'approved' || plan.host_cancelled_at) return jsonError('This event is not available for booking.', 404);
  if (typeof plan.ticket_price_pence !== 'number' || !Number.isInteger(plan.ticket_price_pence) ||
      plan.ticket_price_pence < 30 || plan.ticket_price_pence > 1_000_000) {
    return jsonError('This event does not have a valid ticket price.', 400);
  }
  if (plan.host_id === user.id) return jsonError('Hosts cannot buy a ticket for their own event.', 400);

  const { count, error: attendeeError } = await service.from('plan_attendees')
    .select('user_id', { count: 'exact', head: true })
    .eq('plan_id', plan.id);
  if (attendeeError) return jsonError('Could not check event availability.', 500);
  if ((count ?? 0) + 1 >= plan.max_spots) return jsonError('This event is full.', 409);

  const { data: existingPayment, error: existingError } = await service.from('crm_payments')
    .select('id,status,stripe_checkout_session_id')
    .eq('plan_id', plan.id)
    .eq('user_id', user.id)
    .in('status', ['pending', 'paid', 'refund_pending', 'partially_refunded'])
    .maybeSingle();
  if (existingError) return jsonError('Could not check your existing ticket payment.', 500);
  if (existingPayment?.status === 'pending') {
    try {
      const session = await stripeRequest<{ status?: string; url?: string }>(
        `checkout/sessions/${encodeURIComponent(existingPayment.stripe_checkout_session_id)}`,
        undefined,
        'GET'
      );
      if (session.status === 'open' && session.url) return NextResponse.json({ url: session.url });
      if (session.status === 'complete') return jsonError('Your payment is processing. Refresh your plans in a moment to see the reservation.', 409);
      if (session.status === 'expired') {
        const { error: expiryUpdateError } = await service.from('crm_payments')
          .update({ status: 'expired', updated_at: new Date().toISOString() })
          .eq('id', existingPayment.id);
        if (expiryUpdateError) return jsonError('Could not update the expired checkout record. Please try again later.', 500);
      } else {
        return jsonError('Your existing checkout is still being processed. Please try again shortly.', 409);
      }
    } catch (error) {
      console.error('Could not check the existing event checkout session.', error);
      return jsonError('Could not check your existing checkout. Please try again shortly.', 502);
    }
  } else if (existingPayment) {
    return jsonError('A ticket payment or refund is already associated with your account for this event.', 409);
  }

  const appUrl = process.env.APP_URL ?? new URL(request.url).origin;
  let appOrigin: string;
  try {
    const parsedUrl = new URL(appUrl);
    if (parsedUrl.protocol !== 'https:' && parsedUrl.hostname !== 'localhost') throw new Error('APP_URL must use HTTPS.');
    appOrigin = parsedUrl.origin;
  } catch (error) {
    console.error('Paid event checkout has an invalid APP_URL.', error);
    return jsonError('Paid event checkout is not configured correctly.', 500);
  }

  const paymentId = crypto.randomUUID();
  const params = new URLSearchParams({
    mode: 'payment',
    success_url: `${appOrigin}/community?ticket=success`,
    cancel_url: `${appOrigin}/community?ticket=cancelled`,
    client_reference_id: user.id,
    'line_items[0][quantity]': '1',
    'line_items[0][price_data][currency]': 'gbp',
    'line_items[0][price_data][unit_amount]': String(plan.ticket_price_pence),
    'line_items[0][price_data][product_data][name]': plan.title,
    'metadata[crm_payment_id]': paymentId,
    'metadata[user_id]': user.id,
    'metadata[plan_id]': plan.id,
    'payment_intent_data[metadata][crm_payment_id]': paymentId,
    'payment_intent_data[metadata][user_id]': user.id,
    'payment_intent_data[metadata][plan_id]': plan.id,
  });
  if (user.email) params.set('customer_email', user.email);

  try {
    const session = await stripeRequest<{ id: string; url?: string }>('checkout/sessions', params);
    if (!session.url) return jsonError('Stripe did not return a checkout link.', 502);
    const { error: insertError } = await service.from('crm_payments').insert({
      id: paymentId,
      user_id: user.id,
      source: 'one_time',
      plan_id: plan.id,
      stripe_checkout_session_id: session.id,
      amount_total: plan.ticket_price_pence,
      currency: 'gbp',
      description: `Ticket: ${plan.title}`,
      status: 'pending',
    });
    if (insertError) {
      console.error('Could not persist the pending event ticket payment.', insertError.message);
      try {
        await stripeRequest(`checkout/sessions/${encodeURIComponent(session.id)}/expire`);
      } catch (expireError) {
        console.error('Could not expire an unrecorded event checkout session.', expireError);
      }
      return jsonError('Lantern could not save the ticket payment record. The checkout has been closed; please try again.', 500);
    }

    const [{ data: currentPlan, error: currentPlanError }, { count: currentAttendeeCount, error: currentCountError }] = await Promise.all([
      service.from('plans').select('moderation_status,host_cancelled_at,ticket_price_pence').eq('id', plan.id).maybeSingle(),
      service.from('plan_attendees').select('user_id', { count: 'exact', head: true }).eq('plan_id', plan.id),
    ]);
    if (currentPlanError || currentCountError) {
      console.error('Could not recheck plan availability after creating checkout.', currentPlanError?.message ?? currentCountError?.message);
      return jsonError('Could not confirm event availability. Do not retry until this checkout has been checked.', 502);
    }
    if (!currentPlan || currentPlan.moderation_status !== 'approved' || currentPlan.host_cancelled_at ||
        currentPlan.ticket_price_pence !== plan.ticket_price_pence || (currentAttendeeCount ?? 0) + 1 >= plan.max_spots) {
      try {
        await stripeRequest(`checkout/sessions/${encodeURIComponent(session.id)}/expire`);
      } catch (expireError) {
        console.error('Could not expire checkout after the event became unavailable.', expireError);
        return jsonError('The event became unavailable, but its checkout could not be closed. Contact Lantern staff before retrying.', 502);
      }
      const { error: expiredPaymentError } = await service.from('crm_payments')
        .update({ status: 'expired', updated_at: new Date().toISOString() })
        .eq('id', paymentId);
      if (expiredPaymentError) {
        console.error('Could not update a checkout closed after the event became unavailable.', expiredPaymentError.message);
        return jsonError('The checkout was closed, but Lantern could not update its payment record.', 502);
      }
      return jsonError('This event is no longer available for booking.', 409);
    }
    return NextResponse.json({ url: session.url });
  } catch (error) {
    const message = stripeErrorMessage(error);
    console.error(`Could not create an event ticket checkout session: ${message}`);
    return jsonError('Ticket checkout is unavailable right now. Please try again later.', 502);
  }
}
