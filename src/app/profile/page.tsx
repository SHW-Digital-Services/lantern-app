'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Flame, Sparkles } from 'lucide-react';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import type { User } from '@supabase/supabase-js';

type Membership = { status: string; current_period_end: string };

export default function ProfilePage() {
  const [user, setUser] = useState<User | null>(null);
  const [membership, setMembership] = useState<Membership | null>(null);
  const [loading, setLoading] = useState(isSupabaseConfigured);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let alive = true;
    void (async () => {
      const { data: { user: currentUser } } = await supabase.auth.getUser();
      if (!alive) return;
      setUser(currentUser);
      const returnParams = new URLSearchParams(window.location.search);
      if (currentUser) {
        const attempts = returnParams.get('billing') === 'success' ? 6 : 1;
        for (let attempt = 0; attempt < attempts; attempt += 1) {
          const { data } = await supabase.from('supporter_memberships').select('status,current_period_end').eq('user_id', currentUser.id).maybeSingle();
          if (!alive) return;
          const active = data && ['active', 'trialing'].includes(data.status) && new Date(data.current_period_end) > new Date();
          setMembership(data as Membership | null);
          if (active || attempt === attempts - 1) break;
          await new Promise((resolve) => window.setTimeout(resolve, 2000));
        }
      }
      if (returnParams.get('billing') === 'success') setMessage('Thanks for supporting Lantern. Your badge appears here once Stripe confirms your membership.');
      else if (returnParams.get('billing') === 'cancelled' || returnParams.get('payment') === 'cancelled') setMessage('Checkout was cancelled. No payment was completed.');
      else if (returnParams.get('payment') === 'success') setMessage('Thank you. Stripe is confirming your payment; the CRM will show it once the payment is verified.');
      setLoading(false);
    })();
    return () => { alive = false; };
  }, []);

  const openPortal = async () => {
    setBusy(true); setMessage('');
    try {
      const response = await fetch('/api/supporter/portal', { method: 'POST' });
      const result = await response.json() as { url?: string; error?: string };
      if (!response.ok || !result.url) throw new Error(result.error ?? 'Membership settings are unavailable.');
      window.location.assign(result.url);
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Membership settings are unavailable.'); setBusy(false); }
  };

  const isSupporter = Boolean(membership && ['active', 'trialing'].includes(membership.status) && new Date(membership.current_period_end) > new Date());
  const displayName = user?.user_metadata?.display_name || user?.email?.split('@')[0] || 'Lantern member';

  return <main className="min-h-screen bg-[#FAF8EF] px-5 py-6 text-[#183A1D]">
    <div className="mx-auto max-w-xl">
      <Link href="/community" className="inline-flex items-center gap-2 text-sm font-semibold"><ArrowLeft size={16} /> Back to Lantern</Link>
      <section className="mt-7 rounded-3xl bg-white p-7 shadow-sm sm:p-9">
        <div className="flex h-16 w-16 items-center justify-center rounded-full bg-[#E8F0DB] text-[#2A721D]"><Flame size={28} /></div>
        <p className="mt-5 text-xs font-semibold uppercase tracking-widest text-[#608D1C]">Your profile</p>
        <h1 className="mt-2 font-serif text-3xl">{loading ? 'Loading profile…' : displayName}</h1>
        {user?.user_metadata?.pronouns && <p className="mt-1 text-sm text-[#183A1D]/65">{user.user_metadata.pronouns}</p>}

        {!user && !loading && <div className="mt-5 rounded-xl bg-[#F5F5EA] p-4 text-sm">Sign in to see your profile. <Link href="/sign-in" className="font-semibold text-[#2A721D] underline">Sign in</Link></div>}
        {loading && <p className="mt-5 text-sm text-[#183A1D]/65">Checking your supporter membership…</p>}
        {!loading && isSupporter && <div className="mt-6 inline-flex items-center gap-2 rounded-full bg-[#E8F0DB] px-4 py-2 text-sm font-semibold text-[#183A1D]"><Sparkles size={16} className="text-[#A36A00]" /> Lantern Supporter</div>}
        {!loading && !isSupporter && user && <p className="mt-5 text-sm text-[#183A1D]/65">You’re part of the Lantern community.</p>}
        {message && <p role="status" className="mt-4 rounded-xl bg-[#E8F0DB] p-3 text-sm">{message}</p>}

        <div className="mt-7 flex flex-wrap gap-3 border-t border-[#183A1D]/10 pt-5">
          {isSupporter ? <><Link href="/supporter" className="rounded-full bg-[#183A1D] px-5 py-3 text-sm font-semibold text-white">Supporter features</Link><button onClick={openPortal} disabled={busy} className="rounded-full border border-[#183A1D]/20 px-5 py-3 text-sm font-semibold disabled:opacity-60">{busy ? 'Opening…' : 'Manage subscription'}</button></> : <Link href="/supporter" className="rounded-full bg-[#2A721D] px-5 py-3 text-sm font-semibold text-white">Explore Lantern Supporter</Link>}
        </div>
      </section>
      <p className="mt-5 text-center text-xs text-[#183A1D]/55">The supporter badge shows that you support Lantern. It is not a verification or safety marker.</p>
    </div>
  </main>;
}
