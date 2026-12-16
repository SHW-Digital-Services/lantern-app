import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { verifyStripeSignature } from '@/lib/stripe';

type StripeEvent = {
  type: string;
  data?: { object?: Record<string, unknown> };
};

function referenceId(reference: unknown): string | null {
  if (typeof reference === 'string') return reference;
  if (reference && typeof reference === 'object' && 'id' in reference && typeof reference.id === 'string') return reference.id;
  return null;
}

function text(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function numeric(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function itemPriceId(object: Record<string, unknown>) {
  const items = object.items;
  if (!items || typeof items !== 'object' || !('data' in items) || !Array.isArray(items.data)) return null;
  const first = items.data[0];
  if (!first || typeof first !== 'object' || !('price' in first)) return null;
  return referenceId(first.price);
}

function invoicePaymentIntent(object: Record<string, unknown>) {
  const direct = referenceId(object.payment_intent);
  if (direct) return direct;
  const payments = object.payments;
  if (!payments || typeof payments !== 'object' || !('data' in payments) || !Array.isArray(payments.data)) return null;
  for (const invoicePayment of payments.data) {
    if (!invoicePayment || typeof invoicePayment !== 'object' || !('payment' in invoicePayment)) continue;
    const payment = invoicePayment.payment;
    if (!payment || typeof payment !== 'object' || !('payment_intent' in payment)) continue;
    const paymentIntent = referenceId(payment.payment_intent);
    if (paymentIntent) return paymentIntent;
  }
  return null;
}

export async function POST(request: Request) {
  const payload = await request.text();
  const signature = request.headers.get('stripe-signature');
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!signature || !webhookSecret || !(await verifyStripeSignature(payload, signature, webhookSecret))) {
    return NextResponse.json({ error: 'Invalid webhook signature.' }, { status: 400 });
  }

  let event: StripeEvent;
  try {
    event = JSON.parse(payload) as StripeEvent;
  } catch {
    return NextResponse.json({ error: 'Invalid event payload.' }, { status: 400 });
  }

  const handledEvents = [
    'customer.subscription.created',
    'customer.subscription.updated',
    'customer.subscription.deleted',
    'checkout.session.completed',
    'checkout.session.async_payment_succeeded',
    'checkout.session.async_payment_failed',
    'checkout.session.expired',
    'invoice.paid',
    'invoice.payment_failed',
    'charge.refunded',
  ];
  if (!handledEvents.includes(event.type)) return NextResponse.json({ received: true });

  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!serviceKey || !supabaseUrl) return NextResponse.json({ error: 'Billing storage is not configured.' }, { status: 500 });

  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
  const object = event.data?.object;
  if (!object) return NextResponse.json({ error: 'Event object is missing.' }, { status: 400 });

  if (event.type.startsWith('customer.subscription.')) {
    const userId = object.metadata && typeof object.metadata === 'object' && 'user_id' in object.metadata
      ? text(object.metadata.user_id)
      : null;
    const customerId = referenceId(object.customer);
    const periodEnd = numeric(object.current_period_end);
    if (!text(object.id) || !userId || !customerId || !periodEnd) {
      return NextResponse.json({ error: 'Membership sync data is incomplete.' }, { status: 500 });
    }

    const { error } = await admin.from('supporter_memberships').upsert({
      user_id: userId,
      stripe_customer_id: customerId,
      stripe_subscription_id: object.id,
      stripe_price_id: itemPriceId(object),
      status: text(object.status) ?? 'unknown',
      current_period_end: new Date(periodEnd * 1000).toISOString(),
      cancel_at_period_end: object.cancel_at_period_end === true,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'user_id' });
    if (error) {
      console.error('Could not sync supporter subscription.', error.message);
      return NextResponse.json({ error: 'Membership sync failed.' }, { status: 500 });
    }
    return NextResponse.json({ received: true });
  }

  if (event.type.startsWith('checkout.session.')) {
    const metadata = object.metadata;
    const paymentId = metadata && typeof metadata === 'object' && 'crm_payment_id' in metadata
      ? text(metadata.crm_payment_id)
      : null;
    if (!paymentId) return NextResponse.json({ received: true });

    const paymentStatus = event.type === 'checkout.session.expired'
      ? 'expired'
      : event.type === 'checkout.session.async_payment_failed'
      ? 'failed'
      : event.type === 'checkout.session.async_payment_succeeded' || object.payment_status === 'paid'
        ? 'paid'
        : 'pending';
    const { error } = await admin.from('crm_payments').update({
      stripe_payment_intent_id: referenceId(object.payment_intent),
      stripe_customer_id: referenceId(object.customer),
      amount_total: numeric(object.amount_total) ?? 0,
      currency: text(object.currency)?.toLowerCase() ?? 'gbp',
      status: paymentStatus,
      updated_at: new Date().toISOString(),
    }).eq('id', paymentId);
    if (error) {
      console.error('Could not sync one-time payment.', error.message);
      return NextResponse.json({ error: 'Payment sync failed.' }, { status: 500 });
    }
    return NextResponse.json({ received: true });
  }

  if (event.type === 'charge.refunded') {
    const paymentIntentId = referenceId(object.payment_intent);
    if (!paymentIntentId) return NextResponse.json({ received: true });
    const refundedAmount = numeric(object.amount_refunded);
    const chargedAmount = numeric(object.amount);
    const fullyRefunded = object.refunded === true || (refundedAmount !== null && chargedAmount !== null && refundedAmount >= chargedAmount);
    const { error } = await admin.from('crm_payments').update({
      status: fullyRefunded ? 'refunded' : 'partially_refunded',
      refunded_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }).eq('stripe_payment_intent_id', paymentIntentId);
    if (error) {
      console.error('Could not sync payment refund.', error.message);
      return NextResponse.json({ error: 'Refund sync failed.' }, { status: 500 });
    }
    return NextResponse.json({ received: true });
  }

  const subscriptionId = referenceId(object.subscription);
  const invoiceId = text(object.id);
  if (!subscriptionId) return NextResponse.json({ received: true });
  if (!invoiceId) return NextResponse.json({ error: 'Subscription invoice data is incomplete.' }, { status: 500 });
  const { data: membership, error: membershipError } = await admin.from('supporter_memberships')
    .select('user_id,stripe_customer_id')
    .eq('stripe_subscription_id', subscriptionId)
    .maybeSingle();
  if (membershipError || !membership) {
    console.error('Could not associate Stripe invoice with a Lantern supporter.', membershipError?.message);
    return NextResponse.json({ error: 'Subscription invoice could not be associated with a member.' }, { status: 500 });
  }

  const { error } = await admin.from('crm_payments').upsert({
    user_id: membership.user_id,
    source: 'supporter_subscription',
    stripe_invoice_id: invoiceId,
    stripe_payment_intent_id: invoicePaymentIntent(object),
    stripe_subscription_id: subscriptionId,
    stripe_customer_id: membership.stripe_customer_id,
    stripe_price_id: null,
    amount_total: numeric(event.type === 'invoice.payment_failed' ? object.amount_due : object.amount_paid) ?? 0,
    currency: text(object.currency)?.toLowerCase() ?? 'gbp',
    description: 'Lantern Supporter subscription',
    status: event.type === 'invoice.paid' ? 'paid' : 'failed',
    updated_at: new Date().toISOString(),
  }, { onConflict: 'stripe_invoice_id' });
  if (error) {
    console.error('Could not sync supporter invoice.', error.message);
    return NextResponse.json({ error: 'Invoice sync failed.' }, { status: 500 });
  }
  return NextResponse.json({ received: true });
}
