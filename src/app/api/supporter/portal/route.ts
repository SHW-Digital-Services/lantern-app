import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { stripeRequest } from '@/lib/stripe';

export async function POST() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: 'Lantern is not configured.' }, { status: 503 });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Sign in to manage your membership.' }, { status: 401 });

  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!serviceKey || !supabaseUrl) return NextResponse.json({ error: 'Membership storage is not configured.' }, { status: 503 });

  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
  const { data: membership } = await admin.from('supporter_memberships').select('stripe_customer_id').eq('user_id', user.id).maybeSingle();
  if (!membership?.stripe_customer_id) return NextResponse.json({ error: 'No supporter subscription was found.' }, { status: 404 });

  try {
    const params = new URLSearchParams({ customer: membership.stripe_customer_id, return_url: `${process.env.APP_URL ?? 'https://lantern-lgbtq.online'}/profile` });
    const session = await stripeRequest<{ url?: string }>('billing_portal/sessions', params);
    return session.url ? NextResponse.json({ url: session.url }) : NextResponse.json({ error: 'Stripe did not return a portal link.' }, { status: 502 });
  } catch (error) {
    console.error('Supporter portal could not be created.', error);
    return NextResponse.json({ error: 'Membership settings are unavailable right now.' }, { status: 502 });
  }
}
