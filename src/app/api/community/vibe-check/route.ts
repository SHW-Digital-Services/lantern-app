import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';

type EligiblePlan = {
  id: string;
  title: string;
  city_id: string;
  starts_at_label: string;
};

function jsonError(error: string, status: number) {
  return NextResponse.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } });
}

function getServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false } });
}

async function getEligiblePlans(service: NonNullable<ReturnType<typeof getServiceClient>>, userId: string) {
  const [attendanceResult, hostedResult] = await Promise.all([
    service.from('plan_attendees').select('plan_id').eq('user_id', userId),
    service.from('plans').select('id').eq('host_id', userId),
  ]);
  if (attendanceResult.error || hostedResult.error) {
    console.error('Could not load a member’s Vibe Check meetups.', attendanceResult.error?.message ?? hostedResult.error?.message);
    return { plans: null };
  }

  const planIds = Array.from(new Set([
    ...(attendanceResult.data ?? []).map((attendance) => attendance.plan_id),
    ...(hostedResult.data ?? []).map((plan) => plan.id),
  ]));
  if (planIds.length === 0) return { plans: [] as EligiblePlan[] };

  const { data, error } = await service.from('plans')
    .select('id,title,city_id,starts_at_label')
    .in('id', planIds)
    .order('created_at', { ascending: false });
  if (error) {
    console.error('Could not load plan details for the Vibe Check.', error.message);
    return { plans: null };
  }
  return { plans: (data ?? []) as EligiblePlan[] };
}

export async function GET() {
  const authClient = await createSupabaseServerClient();
  if (!authClient) return jsonError('Lantern is not configured.', 503);
  const { data: { user } } = await authClient.auth.getUser();
  if (!user) return jsonError('Sign in to check in after a meetup.', 401);

  const service = getServiceClient();
  if (!service) return jsonError('Community safety reporting is not configured.', 503);
  const { plans } = await getEligiblePlans(service, user.id);
  if (!plans) return jsonError('Could not load your meetups.', 500);
  return NextResponse.json({ plans }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request: Request) {
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) return jsonError('Cross-site request rejected.', 403);

  const authClient = await createSupabaseServerClient();
  if (!authClient) return jsonError('Lantern is not configured.', 503);
  const { data: { user } } = await authClient.auth.getUser();
  if (!user) return jsonError('Sign in to submit a Vibe Check.', 401);

  const service = getServiceClient();
  if (!service) return jsonError('Community safety reporting is not configured.', 503);

  let body: { action?: unknown; planId?: unknown; rating?: unknown; details?: unknown };
  try {
    body = await request.json() as typeof body;
  } catch {
    return jsonError('Invalid request body.', 400);
  }
  if (!['rating', 'report'].includes(String(body.action)) ||
      typeof body.planId !== 'string' || body.planId.trim().length === 0 || body.planId.length > 80) {
    return jsonError('Choose a meetup and a Vibe Check action.', 400);
  }
  if (body.action === 'rating' && (!Number.isInteger(body.rating) || Number(body.rating) < 1 || Number(body.rating) > 5)) {
    return jsonError('Choose a star rating from 1 to 5.', 400);
  }
  if (body.action === 'report' &&
      (typeof body.details !== 'string' || body.details.trim().length === 0 || body.details.length > 3000)) {
    return jsonError('Describe what happened in 3,000 characters or fewer.', 400);
  }

  const { plans } = await getEligiblePlans(service, user.id);
  if (!plans) return jsonError('Could not verify this meetup.', 500);
  const plan = plans.find((item) => item.id === body.planId);
  if (!plan) return jsonError('Choose a meetup you attended or hosted.', 404);

  if (body.action === 'rating') {
    const { error } = await service.from('community_vibe_ratings').upsert({
      user_id: user.id,
      plan_id: plan.id,
      rating: Number(body.rating),
    }, { onConflict: 'user_id,plan_id' });
    if (error) {
      console.error('Could not save a Vibe Check rating.', error.message);
      return jsonError('Could not save your rating. Please try again.', 500);
    }
    return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
  }

  const details = String(body.details).trim();
  const description = [
    `Meetup: ${plan.title}`,
    `City: ${plan.city_id}`,
    `When: ${plan.starts_at_label}`,
    `Lantern plan ID: ${plan.id}`,
    '',
    'Member report:',
    details,
  ].join('\n');
  const { data: ticket, error } = await service.from('crm_tickets').insert({
    customer_id: user.id,
    subject: `Community safety report: ${plan.title}`.slice(0, 240),
    description,
    status: 'open',
    priority: 'high',
  }).select('id').single();
  if (error) {
    console.error('Could not create a CRM ticket for a community safety report.', error.message);
    return jsonError('Could not send your report to Lantern staff. Please try again.', 500);
  }
  return NextResponse.json({ ok: true, ticketId: ticket.id }, { headers: { 'Cache-Control': 'no-store' } });
}
