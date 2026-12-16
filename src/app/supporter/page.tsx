'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, CalendarDays, Check, Clipboard, Lightbulb, MessageCircle, Sparkles, Users } from 'lucide-react';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import type { SupporterInterval } from '@/lib/stripe';
import type { User } from '@supabase/supabase-js';

type Membership = { status: string; current_period_end: string };
type FeedbackPost = { id: string; user_id: string; message: string; created_at: string };
type Preferences = { soberFriendly: boolean; walkInBuddy: boolean; stepFree: boolean };
const DEFAULT_PREFERENCES: Preferences = { soberFriendly: false, walkInBuddy: false, stepFree: false };
const GUIDES = [
  { title: 'Coffee and a gentle hello', detail: 'A relaxed first meetup with a clear finish time and an easy conversation starter.', outline: 'Coffee and a gentle hello\nMeet at: [welcoming, step-free cafe]\nPlan: Introductions, order a drink, and choose a nearby short walk\nGood to know: No pressure to stay the whole time.' },
  { title: 'Neighbourhood wander', detail: 'A small group walk with a simple route, meeting point, and weather backup.', outline: 'Neighbourhood wander\nMeet at: [recognisable public meeting point]\nRoute: [short, step-free route]\nBackup: [nearby indoor option]\nGood to know: Mention pace, toilets, and what to bring.' },
  { title: 'Sober-friendly social', detail: 'A welcoming get-together where alcohol is never the focus.', outline: 'Sober-friendly social\nMeet at: [venue with appealing non-alcoholic options]\nPlan: [low-pressure activity]\nGood to know: Name the alcohol-free options and any access details.' },
];

export default function SupporterPage() {
  const [user, setUser] = useState<User | null>(null);
  const [membership, setMembership] = useState<Membership | null>(null);
  const [preferences, setPreferences] = useState<Preferences>(DEFAULT_PREFERENCES);
  const [posts, setPosts] = useState<FeedbackPost[]>([]);
  const [message, setMessage] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [billingInterval, setBillingInterval] = useState<SupporterInterval>('month');

  const isSupporter = Boolean(membership && ['active', 'trialing'].includes(membership.status) && new Date(membership.current_period_end) > new Date());

  useEffect(() => {
    if (!isSupabaseConfigured) { setLoaded(true); return; }
    let alive = true;
    void (async () => {
      const { data: { user: currentUser } } = await supabase.auth.getUser();
      if (!alive) return;
      setUser(currentUser);
      if (currentUser) {
        const [{ data: member }, { data: saved }] = await Promise.all([
          supabase.from('supporter_memberships').select('status,current_period_end').eq('user_id', currentUser.id).maybeSingle(),
          supabase.from('user_preferences').select('preferences').eq('user_id', currentUser.id).maybeSingle(),
        ]);
        if (!alive) return;
        setMembership(member as Membership | null);
        if (saved?.preferences) setPreferences({ ...DEFAULT_PREFERENCES, ...(saved.preferences as Partial<Preferences>) });
      }
      setLoaded(true);
    })();
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (!user || !isSupporter) return;
    let alive = true;
    void supabase.from('supporter_feedback').select('id,user_id,message,created_at').order('created_at', { ascending: true }).limit(100)
      .then(({ data }) => { if (alive && data) setPosts(data as FeedbackPost[]); });
    return () => { alive = false; };
  }, [user, isSupporter]);

  const startCheckout = async () => {
    setBusy(true); setNotice('');
    try {
      const response = await fetch('/api/supporter/checkout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ interval: billingInterval }) });
      const result = await response.json() as { url?: string; error?: string };
      if (!response.ok || !result.url) throw new Error(result.error ?? 'Checkout could not be opened.');
      window.location.assign(result.url);
    } catch (error) { setNotice(error instanceof Error ? error.message : 'Checkout could not be opened.'); setBusy(false); }
  };

  const openPortal = async () => {
    setBusy(true); setNotice('');
    try {
      const response = await fetch('/api/supporter/portal', { method: 'POST' });
      const result = await response.json() as { url?: string; error?: string };
      if (!response.ok || !result.url) throw new Error(result.error ?? 'Membership settings are unavailable.');
      window.location.assign(result.url);
    } catch (error) { setNotice(error instanceof Error ? error.message : 'Membership settings are unavailable.'); setBusy(false); }
  };

  const savePreferences = async () => {
    if (!user) return;
    setBusy(true); setNotice('');
    const { error } = await supabase.from('user_preferences').upsert({ user_id: user.id, preferences, updated_at: new Date().toISOString() });
    setNotice(error ? 'Could not save your preferences. Please try again.' : 'Your discovery preferences are saved.');
    setBusy(false);
  };

  const postFeedback = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!user || message.trim().length < 3) return;
    setBusy(true); setNotice('');
    const { data, error } = await supabase.from('supporter_feedback').insert({ user_id: user.id, message: message.trim() }).select('id,user_id,message,created_at').single();
    if (error) setNotice('Your message could not be posted. Please try again.');
    else if (data) { setPosts((current) => [...current, data as FeedbackPost]); setMessage(''); }
    setBusy(false);
  };

  const copyGuide = async (outline: string) => {
    await navigator.clipboard.writeText(outline);
    setNotice('Planning outline copied. Make it your own before sharing.');
  };

  if (!loaded) return <main className="min-h-screen bg-[#FAF8EF] p-8 text-[#183A1D]">Loading supporter options…</main>;

  return (
    <main className="min-h-screen bg-[#FAF8EF] text-[#183A1D]">
      <header className="mx-auto flex max-w-3xl items-center justify-between px-5 py-5">
        <Link href="/community" className="inline-flex items-center gap-2 text-sm font-semibold"><ArrowLeft size={16} /> Back to Lantern</Link>
        {user && <Link href="/profile" className="text-sm font-semibold text-[#2A721D]">Your profile</Link>}
      </header>
      <div className="mx-auto max-w-3xl space-y-7 px-5 pb-20">
        <section className="rounded-3xl bg-[#183A1D] p-7 text-[#FAF8EF] sm:p-10">
          <p className="mb-3 inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[.16em] text-[#F4B94F]"><Sparkles size={15} /> Lantern Supporter</p>
          <h1 className="max-w-xl font-serif text-4xl leading-tight sm:text-5xl">Help Lantern make room for more good company.</h1>
          <p className="mt-4 max-w-xl text-sm leading-7 text-white/80">Support the community and get thoughtful tools for finding, hosting, and shaping local connection.</p>
          <div className="mt-6 flex flex-wrap gap-3 text-xs text-white/85">
            <span className="rounded-full bg-white/10 px-3 py-2">Profile-only supporter badge</span>
            <span className="rounded-full bg-white/10 px-3 py-2">Saved discovery preferences</span>
            <span className="rounded-full bg-white/10 px-3 py-2">Host guides and feedback circle</span>
          </div>
        </section>

        {!isSupporter && <section className="rounded-3xl border border-[#183A1D]/15 bg-white p-6 sm:p-8">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div><p className="text-xs font-semibold uppercase tracking-widest text-[#608D1C]">Choose your plan</p><h2 className="mt-2 font-serif text-2xl">Support at your pace</h2><p className="mt-2 text-sm text-[#183A1D]/70">Cancel any time through Stripe’s secure billing portal.</p></div>
            <div className="flex rounded-full bg-[#E8F0DB] p-1 text-xs font-semibold">
              {(['month', 'year'] as const).map((interval) => <button key={interval} onClick={() => setBillingInterval(interval)} className={`rounded-full px-4 py-2 ${billingInterval === interval ? 'bg-white shadow-sm' : 'text-[#183A1D]/65'}`}>{interval === 'month' ? 'Monthly' : 'Yearly'}</button>)}
            </div>
          </div>
          <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-[#F5F5EA] p-5">
            <div><strong className="text-3xl">{billingInterval === 'month' ? '£4.99' : '£39.99'}</strong><span className="ml-2 text-sm text-[#183A1D]/65">per {billingInterval}</span>{billingInterval === 'year' && <p className="mt-1 text-xs text-[#608D1C]">Save £19.89 compared with monthly billing.</p>}</div>
            {!user ? <div className="flex flex-wrap gap-3"><Link href="/sign-in?next=/supporter" className="rounded-full bg-[#2A721D] px-5 py-3 text-sm font-semibold text-white">Sign in to support Lantern <ArrowRight className="ml-2 inline" size={15} /></Link><Link href="/sign-up?next=/supporter" className="rounded-full border border-[#183A1D]/20 px-5 py-3 text-sm font-semibold">Create an account</Link></div> : <button disabled={busy} onClick={startCheckout} className="rounded-full bg-[#2A721D] px-5 py-3 text-sm font-semibold text-white disabled:opacity-60">{busy ? 'Opening checkout…' : 'Become a supporter'} <ArrowRight className="ml-2 inline" size={15} /></button>}
          </div>
        </section>}

        {isSupporter && <div className="rounded-2xl border border-[#608D1C]/30 bg-[#E8F0DB] p-4 text-sm"><span className="font-semibold">You’re supporting Lantern.</span> Your membership renews or ends on {new Date(membership!.current_period_end).toLocaleDateString('en-GB')}. <button onClick={openPortal} disabled={busy} className="ml-2 underline">Manage billing</button></div>}

        <section className="grid gap-4 sm:grid-cols-2">
          <article className="rounded-2xl border border-[#183A1D]/12 bg-white p-5"><CalendarDays className="text-[#608D1C]" /><h2 className="mt-3 font-serif text-xl">Your discovery, your way</h2><p className="mt-2 text-sm leading-6 text-[#183A1D]/70">Save the kinds of plans you want to find more easily. These are private to your account.</p></article>
          <article className="rounded-2xl border border-[#183A1D]/12 bg-white p-5"><Users className="text-[#608D1C]" /><h2 className="mt-3 font-serif text-xl">Shape what comes next</h2><p className="mt-2 text-sm leading-6 text-[#183A1D]/70">Share ideas with other supporters. Feedback helps inform the roadmap; it doesn’t guarantee a feature will be built.</p></article>
        </section>

        {isSupporter ? <>
          <section id="feedback-group" className="rounded-3xl border border-[#183A1D]/12 bg-white p-6 sm:p-8">
            <div className="flex flex-wrap items-start justify-between gap-4"><div><p className="text-xs font-semibold uppercase tracking-widest text-[#608D1C]">Saved discovery</p><h2 className="mt-2 font-serif text-2xl">What feels right for you?</h2></div><button onClick={savePreferences} disabled={busy} className="rounded-full bg-[#183A1D] px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">Save preferences</button></div>
            <div className="mt-5 grid gap-3 sm:grid-cols-3">
              {([['soberFriendly', 'Sober-friendly plans'], ['walkInBuddy', 'Walk-in buddies'], ['stepFree', 'Step-free access']] as const).map(([key, label]) => <label key={key} className="flex cursor-pointer items-center gap-3 rounded-xl bg-[#F5F5EA] p-4 text-sm"><input type="checkbox" checked={preferences[key]} onChange={(event) => setPreferences((current) => ({ ...current, [key]: event.target.checked }))} className="h-4 w-4 accent-[#2A721D]" />{label}</label>)}
            </div>
          </section>

          <section className="rounded-3xl border border-[#183A1D]/12 bg-white p-6 sm:p-8">
            <p className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-[#608D1C]"><Lightbulb size={15} /> Host a plan</p><h2 className="mt-2 font-serif text-2xl">A few friendly starting points</h2><p className="mt-2 text-sm text-[#183A1D]/70">Use these outlines as inspiration. Adapt them to your group and local venue.</p>
            <div className="mt-5 grid gap-3">{GUIDES.map((guide) => <article key={guide.title} className="flex flex-col justify-between gap-3 rounded-2xl bg-[#F5F5EA] p-4 sm:flex-row sm:items-center"><div><h3 className="font-semibold">{guide.title}</h3><p className="mt-1 text-sm text-[#183A1D]/70">{guide.detail}</p></div><button onClick={() => void copyGuide(guide.outline)} className="shrink-0 rounded-full border border-[#183A1D]/20 px-4 py-2 text-xs font-semibold"><Clipboard className="mr-1 inline" size={14} />Copy outline</button></article>)}</div>
            <p className="mt-4 text-xs leading-5 text-[#183A1D]/60">Keep exact meeting details private until your group is confirmed. Never describe a gathering as guaranteed safe.</p>
          </section>

          <section className="rounded-3xl border border-[#183A1D]/12 bg-white p-6 sm:p-8">
            <p className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-[#608D1C]"><MessageCircle size={15} /> Supporter feedback group</p><h2 className="mt-2 font-serif text-2xl">What should Lantern make easier?</h2><p className="mt-2 text-sm text-[#183A1D]/70">Messages are visible to active supporters. Please don’t share personal or sensitive information.</p>
            <div className="mt-5 max-h-72 space-y-3 overflow-y-auto rounded-2xl bg-[#F5F5EA] p-4">{posts.length === 0 ? <p className="text-sm text-[#183A1D]/60">Start the conversation with an idea or a question.</p> : posts.map((post) => <article key={post.id} className="rounded-xl bg-white p-3"><p className="text-xs font-semibold text-[#608D1C]">Lantern supporter</p><p className="mt-1 whitespace-pre-wrap text-sm">{post.message}</p><time className="mt-2 block text-[10px] text-[#183A1D]/50">{new Date(post.created_at).toLocaleString('en-GB')}</time></article>)}</div>
            <form onSubmit={postFeedback} className="mt-3 flex gap-2"><label className="sr-only" htmlFor="supporter-feedback">Your idea or question</label><input id="supporter-feedback" value={message} onChange={(event) => setMessage(event.target.value)} maxLength={2000} minLength={3} required placeholder="Share an idea or question…" className="min-w-0 flex-1 rounded-full border border-[#183A1D]/15 px-4 py-3 text-sm" /><button disabled={busy} className="rounded-full bg-[#2A721D] px-5 py-3 text-sm font-semibold text-white disabled:opacity-60">Post</button></form>
          </section>

          <section className="rounded-3xl bg-[#E8F0DB] p-6"><p className="text-xs font-semibold uppercase tracking-widest text-[#608D1C]">Supporter gathering</p><h2 className="mt-2 font-serif text-2xl">Help us plan the first one</h2><p className="mt-2 text-sm leading-6 text-[#183A1D]/75">Gathering dates will be shared here as they’re arranged. Add your suggestions to the feedback group so we can choose a format that works for the community.</p><a href="#feedback-group" className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-[#2A721D]">Share an idea <ArrowRight size={15} /></a></section>
        </> : <section className="rounded-3xl border border-[#183A1D]/12 bg-white p-6 sm:p-8"><h2 className="font-serif text-2xl">What supporters unlock</h2><ul className="mt-4 grid gap-3 text-sm text-[#183A1D]/80 sm:grid-cols-2">{['A supporter badge on your profile', 'Private, saved discovery preferences', 'Event-hosting outlines and practical guides', 'A supporter feedback group', 'Invitations to occasional supporter gatherings'].map((benefit) => <li key={benefit} className="flex items-center gap-2"><Check size={16} className="shrink-0 text-[#608D1C]" />{benefit}</li>)}</ul></section>}

        {notice && <p role="status" className="rounded-xl bg-[#E8F0DB] p-3 text-sm">{notice}</p>}
        <footer className="text-center text-xs text-[#183A1D]/55">Your subscription is processed securely by Stripe. <Link href="/" className="underline">From new places to familiar faces and safe spaces.</Link></footer>
      </div>
    </main>
  );
}
