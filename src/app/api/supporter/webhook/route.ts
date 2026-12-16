import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { verifyStripeSignature } from '@/lib/stripe';

type StripeSubscription = {
  id: string;
  customer: string;
  status: string;
  current_period_end: number;
  metadata?: { user_id?: string };
  items?: { data?: Array<{ current_period_end?: number; price?: { id?: string } }> };
};

export async function POST(request: Request) {
  const payload = await request.text();
  const signature = request.headers.get('stripe-signature');
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!signature || !webhookSecret || !(await verifyStripeSignature(payload, signature, webhookSecret))) {
    return NextResponse.json({ error: 'Invalid webhook signature.' }, { status: 400 });
  }

  const event = JSON.parse(payload) as { type: string; data?: { object?: StripeSubscription } };
  if (!['customer.subscription.created', 'customer.subscription.updated', 'customer.subscription.deleted'].includes(event.type)) {
    return NextResponse.json({ received: true });
  }

  const subscription = event.data?.object;
  const userId = subscription?.metadata?.user_id;
  const customerId = typeof subscription?.customer === 'string' ? subscription.customer : (subscription?.customer as unknown as { id?: string } | undefined)?.id;
  const periodEnd = subscription?.current_period_end ?? subscription?.items?.data?.[0]?.current_period_end;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!subscription || !userId || !customerId || !periodEnd || !serviceKey || !supabaseUrl) {
    return NextResponse.json({ error: 'Membership sync is not configured.' }, { status: 500 });
  }

  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
  const { error } = await admin.from('supporter_memberships').upsert({
    user_id: userId,
    stripe_customer_id: customerId,
    stripe_subscription_id: subscription.id,
    stripe_price_id: subscription.items?.data?.[0]?.price?.id ?? null,
    status: subscription.status,
    current_period_end: new Date(periodEnd * 1000).toISOString(),
    updated_at: new Date().toISOString(),
  }, { onConflict: 'user_id' });
  if (error) {
    console.error('Could not sync supporter subscription.', error.message);
    return NextResponse.json({ error: 'Membership sync failed.' }, { status: 500 });
  }
  return NextResponse.json({ received: true });
}
