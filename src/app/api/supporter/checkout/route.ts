import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { stripeErrorMessage, stripeRequest, SUPPORTER_PRICES, type SupporterInterval } from '@/lib/stripe';

export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: 'Lantern is not configured.' }, { status: 503 });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Sign in to become a supporter.' }, { status: 401 });
  if (!process.env.STRIPE_SECRET_KEY || !process.env.STRIPE_WEBHOOK_SECRET || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json({ error: 'Supporter billing is not configured yet.' }, { status: 503 });
  }

  const { data: existingMembership, error: membershipError } = await supabase.from('supporter_memberships')
    .select('status,current_period_end').eq('user_id', user.id).maybeSingle();
  if (membershipError) return NextResponse.json({ error: 'Supporter membership storage is not ready yet.' }, { status: 503 });
  if (existingMembership && ['active', 'trialing'].includes(existingMembership.status) && new Date(existingMembership.current_period_end) > new Date()) {
    return NextResponse.json({ error: 'You already have an active supporter membership.' }, { status: 409 });
  }

  let interval: SupporterInterval;
  try {
    const body = await request.json() as { interval?: string };
    interval = body.interval === 'year' ? 'year' : body.interval === 'month' ? 'month' : (() => { throw new Error(); })();
  } catch {
    return NextResponse.json({ error: 'Choose a monthly or yearly plan.' }, { status: 400 });
  }

  const appUrl = process.env.APP_URL ?? 'https://lantern-lgbtq.online';
  const url = new URL(appUrl);
  if (url.protocol !== 'https:' && url.hostname !== 'localhost') {
    return NextResponse.json({ error: 'APP_URL must use HTTPS.' }, { status: 500 });
  }

  const params = new URLSearchParams({
    mode: 'subscription',
    success_url: `${url.origin}/profile?billing=success`,
    cancel_url: `${url.origin}/supporter?billing=cancelled`,
    client_reference_id: user.id,
    'line_items[0][quantity]': '1',
    'line_items[0][price_data][currency]': 'gbp',
    'line_items[0][price_data][unit_amount]': String(SUPPORTER_PRICES[interval].amount),
    'line_items[0][price_data][product_data][name]': 'Lantern Supporter',
    'line_items[0][price_data][recurring][interval]': interval,
    'metadata[user_id]': user.id,
    'subscription_data[metadata][user_id]': user.id,
  });
  if (user.email) params.set('customer_email', user.email);

  try {
    const session = await stripeRequest<{ url?: string }>('checkout/sessions', params);
    if (!session.url) throw new Error('Stripe did not return a checkout link.');
    return NextResponse.json({ url: session.url });
  } catch (error) {
    const message = stripeErrorMessage(error);
    console.error(`Supporter checkout could not be created: ${message}`);
    return NextResponse.json({ error: 'Checkout is unavailable right now. Please try again later.' }, { status: 502 });
  }
}
