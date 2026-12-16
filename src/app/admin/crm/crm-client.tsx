'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, ClipboardList, Contact, CreditCard, Download, LifeBuoy, MapPin, MessageCircle, Package, ShieldCheck, Users, UserPlus, LoaderCircle, Search, ClipboardCheck } from 'lucide-react';

type View = 'customers' | 'tasks' | 'contacts' | 'tickets' | 'venues' | 'plans' | 'billing' | 'team' | 'products' | 'audit' | 'chat';
type RecordRow = {
  [key: string]: unknown;
  id?: string;
  user_id?: string;
  userId?: string;
  email?: string;
  displayName?: string;
  pronouns?: string;
  phone?: string;
  createdAt?: string;
  created_at?: string;
  membership?: { status?: string } | null;
  selected?: boolean;
  title?: string;
  description?: string;
  customerId?: string;
  customer_id?: string;
  assignedTo?: string;
  assigned_to?: string;
  status?: string;
  priority?: string;
  dueAt?: string;
  due_at?: string;
  name?: string;
  source?: string;
  notes?: string;
  subject?: string;
  contactId?: string;
  contact_id?: string;
  attachmentUrls?: string[];
  attachment_urls?: string[];
  attachmentText?: string;
  message?: string;
  body?: string;
  channel?: string;
  direction?: string;
  staff_id?: string;
  priceId?: string;
  stripe_price_id?: string;
  active?: boolean;
  moderation_status?: string;
  city_id?: string;
  host_name?: string;
  starts_at_label?: string;
  role?: string;
  customer?: { email?: string; displayName?: string } | null;
  created_by?: string;
  safety_tags?: string[];
  cityId?: string;
  neighborhood?: string;
  category?: string;
  safetyTagsText?: string;
  nextInterval?: string;
  current_period_end?: string;
  cancel_at_period_end?: boolean;
  amount_total?: number;
  currency?: string;
  stripe_payment_intent_id?: string;
  product_id?: string;
  action?: string;
  entity_type?: string;
  entity_id?: string;
  actor_id?: string;
  details?: unknown;
  sender_name?: string;
  content?: string;
  kind?: string;
  interval?: string;
  subscriptionUserId?: string;
  subscriptionInterval?: string;
  paymentUserId?: string;
  paymentMode?: string;
  productId?: string;
  amount?: string | number;
  paymentDescription?: string;
};
const NAV: { id: View; label: string; icon: typeof Users }[] = [
  { id: 'customers', label: 'Customers', icon: Users }, { id: 'tasks', label: 'Tasks', icon: ClipboardList },
  { id: 'contacts', label: 'Contacts', icon: Contact }, { id: 'tickets', label: 'Support inbox', icon: LifeBuoy },
  { id: 'venues', label: 'Safe spaces', icon: MapPin }, { id: 'plans', label: 'Plan moderation', icon: ClipboardCheck },
  { id: 'billing', label: 'Billing', icon: CreditCard },
  { id: 'team', label: 'Team access', icon: ShieldCheck }, { id: 'products', label: 'Products', icon: Package },
  { id: 'audit', label: 'Audit log', icon: ClipboardList }, { id: 'chat', label: 'Team chat', icon: MessageCircle },
];
const sectionFor: Record<View, string> = { customers: 'customers', tasks: 'tasks', contacts: 'contacts', tickets: 'tickets', venues: 'venues', plans: 'plans', billing: 'billing', team: 'staff', products: 'products', audit: 'audit', chat: 'chat' };
const cx = 'w-full rounded-xl border border-[#183A1D]/15 bg-white px-3 py-2.5 text-sm text-[#183A1D] outline-none focus:border-[#2A721D] focus:ring-2 focus:ring-[#2A721D]/15';
const btn = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-full bg-[#183A1D] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#2A721D] disabled:cursor-not-allowed disabled:opacity-60';
const formatGbp = (amount: number) => new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' }).format(amount / 100);
const CRM_CITIES = [
  { id: 'manchester', name: 'Manchester' }, { id: 'london', name: 'London' },
  { id: 'bristol', name: 'Bristol' }, { id: 'southampton', name: 'Southampton' },
  { id: 'edinburgh', name: 'Edinburgh' }, { id: 'dublin', name: 'Dublin' },
  { id: 'llangollen', name: 'Llangollen' },
];

export default function CrmPage() {
  const [view, setView] = useState<View>('customers');
  const [rows, setRows] = useState<RecordRow[]>([]);
  const [customers, setCustomers] = useState<RecordRow[]>([]);
  const [payments, setPayments] = useState<RecordRow[]>([]);
  const [products, setProducts] = useState<RecordRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [search, setSearch] = useState('');
  const [form, setForm] = useState<RecordRow>({});
  const [chatText, setChatText] = useState('');
  const [checkoutUrl, setCheckoutUrl] = useState('');

  const load = useCallback(async (selected: View = view) => {
    try {
      const response = await fetch(`/api/crm?view=${sectionFor[selected]}`, { cache: 'no-store' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? 'Unable to load this CRM section.');
      const list = selected === 'billing' ? data.memberships ?? [] : data[sectionFor[selected]] ?? [];
      setRows(list);
      if (selected === 'customers') setCustomers(list);
      if (selected === 'billing') {
        setPayments(data.payments ?? []);
        setProducts(data.products ?? []);
      }
      if (selected === 'team' || selected === 'tasks' || selected === 'tickets' || selected === 'billing') {
        const people = await fetch('/api/crm?view=customers', { cache: 'no-store' });
        if (people.ok) setCustomers((await people.json()).customers ?? []);
      }
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to load CRM.'); }
    finally { setLoading(false); }
  }, [view]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(view); }, 0);
    return () => window.clearTimeout(timer);
  }, [load, view]);

  async function submit(action: string, payload: RecordRow) {
    setBusy(true); setError(''); setNotice(''); setCheckoutUrl('');
    try {
      const response = await fetch('/api/crm', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, ...payload }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? 'Could not save this change.');
      if (typeof data.url === 'string') setCheckoutUrl(data.url);
      setNotice(data.emailConfirmationRequired ? 'Contact details saved. The member must confirm their new email address.' : 'Saved.'); setForm({}); await load(view); return data;
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not save this change.'); return null; }
    finally { setBusy(false); }
  }

  async function exportSelected() {
    const ids = rows.filter((item) => item.selected).map((item) => item.id);
    if (!ids.length) { setError('Select at least one customer to export.'); return; }
    const result = await submit('customer-export', { userIds: ids });
    if (result) {
      const blob = new Blob([JSON.stringify(result.records, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = 'lantern-customer-export.json'; link.click(); URL.revokeObjectURL(url);
    }
  }

  const visibleRows = rows.filter((row) => JSON.stringify(row).toLowerCase().includes(search.toLowerCase()));
  const title = NAV.find((item) => item.id === view)?.label ?? 'CRM';
  const person = (id?: unknown) => customers.find((customer) => customer.id === id)?.email ?? '—';
  const updateRow = (id: string | undefined, patch: RecordRow) => setRows((current) => current.map((item) => (item.id ?? item.user_id) === id ? { ...item, ...patch } : item));

  return <main className="min-h-screen bg-[#FAF8EF] text-[#183A1D]">
    <header className="border-b border-[#183A1D]/10 bg-white/75 px-5 py-4 sm:px-8">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4">
        <div><Link href="/" className="text-lg font-bold tracking-tight">lantern<span className="text-[#D69332]">.</span> <span className="ml-2 text-sm font-medium text-[#61705C]">Operations</span></Link><p className="mt-1 text-xs text-[#677364]">Private workspace for Lantern staff</p></div>
        <Link href="/community" className="inline-flex items-center gap-2 rounded-full border border-[#183A1D]/15 px-4 py-2 text-xs font-semibold hover:bg-[#E8F0DB]"><ArrowLeft size={15}/> Back to community</Link>
      </div>
    </header>
    <div className="mx-auto grid max-w-7xl gap-5 px-4 py-6 sm:px-7 lg:grid-cols-[220px_minmax(0,1fr)]">
      <nav aria-label="CRM sections" className="grid grid-cols-2 gap-1 self-start rounded-2xl border border-[#183A1D]/10 bg-white p-2 sm:grid-cols-3 lg:sticky lg:top-5 lg:block lg:space-y-1">
        {NAV.map(({ id, label, icon: Icon }) => <button key={id} onClick={() => { setLoading(true); setError(''); setView(id); setSearch(''); setNotice(''); }} aria-current={view === id ? 'page' : undefined} className={`flex min-h-10 w-full items-center gap-2 rounded-xl px-3 text-left text-xs font-semibold transition ${view === id ? 'bg-[#E8F0DB] text-[#183A1D]' : 'text-[#596655] hover:bg-[#FAF8EF]'}`}><Icon size={15}/>{label}</button>)}
      </nav>

      <section className="min-w-0 rounded-2xl border border-[#183A1D]/10 bg-white p-4 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4"><div><p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#688052]">Lantern CRM</p><h1 className="mt-1 font-serif text-3xl">{title}</h1></div>
          <div className="flex flex-wrap gap-2">
            {view === 'customers' && <><button className={btn} onClick={() => void exportSelected()}><Download size={15}/> Export selected</button><button className="inline-flex min-h-10 items-center gap-2 rounded-full border border-[#183A1D]/15 px-4 text-sm font-semibold hover:bg-[#E8F0DB]" onClick={() => setForm({ kind: 'invite' })}><UserPlus size={15}/> Invite customer</button></>}
            <button className="min-h-10 rounded-full border border-[#183A1D]/15 px-4 text-sm font-semibold hover:bg-[#E8F0DB]" onClick={() => {setLoading(true);void load();}}>Refresh</button>
          </div>
        </div>

        {error && <p role="alert" className="mt-4 rounded-xl bg-[#F9ECE8] p-3 text-sm text-[#853F32]">{error}</p>}
        {notice && <p role="status" className="mt-4 rounded-xl bg-[#E8F0DB] p-3 text-sm">{notice}</p>}
        {!['audit', 'chat'].includes(view) && <label className="relative mt-5 block max-w-md"><Search size={16} className="absolute left-3 top-3 text-[#73806E]"/><input className={`${cx} pl-9`} value={search} onChange={(event) => setSearch(event.target.value)} placeholder={`Search ${title.toLowerCase()}…`} aria-label={`Search ${title.toLowerCase()}`}/></label>}

        {view === 'customers' && <div className="mt-5 overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm"><thead className="border-b border-[#183A1D]/10 text-xs text-[#677364]"><tr><th className="p-3"><span className="sr-only">Export</span></th><th className="p-3">Name</th><th className="p-3">Email</th><th className="p-3">Phone</th><th className="p-3">Created</th><th className="p-3">Supporter</th><th className="p-3">Actions</th></tr></thead><tbody>{visibleRows.map((row) => <tr className="border-b border-[#183A1D]/[.07]" key={row.id}><td className="p-3"><input type="checkbox" checked={!!row.selected} onChange={(e) => updateRow(row.id, { selected: e.target.checked })} aria-label={`Select ${row.email} for export`}/></td><td className="p-3">{row.displayName || '—'}<span className="block text-xs text-[#758070]">{row.pronouns || 'Pronouns not set'}</span></td><td className="p-3">{row.email}</td><td className="p-3">{row.phone || '—'}</td><td className="p-3">{row.createdAt ? new Date(row.createdAt).toLocaleDateString() : '—'}</td><td className="p-3">{row.membership?.status ?? 'Free'}</td><td className="p-3"><div className="flex gap-2"><button className="text-xs font-semibold underline" onClick={() => setForm({ kind: 'customer', userId: row.id, email: row.email, displayName: row.displayName, phone: row.phone, pronouns: row.pronouns })}>Edit details</button><button className="text-xs font-semibold text-[#984b3c] underline" onClick={async () => { if (window.confirm(`Delete the Lantern account for ${row.email}?`)) await submit('delete-customer', { userId: row.id }); }}>Delete</button></div></td></tr>)}</tbody></table></div>}

        {view === 'tasks' && <><form className="mt-5 grid gap-3 rounded-2xl bg-[#FAF8EF] p-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); void submit('task-save', form); }}><h2 className="sm:col-span-2 font-semibold">New customer task</h2><input className={cx} placeholder="Task title" value={form.title ?? ''} onChange={(e) => setForm({ ...form, title: e.target.value })} required/><select className={cx} value={form.customerId ?? ''} onChange={(e) => setForm({ ...form, customerId: e.target.value })}><option value="">No linked customer</option>{customers.map((c) => <option value={c.id} key={c.id}>{c.email}</option>)}</select><textarea className={`${cx} sm:col-span-2`} placeholder="Description" value={form.description ?? ''} onChange={(e) => setForm({ ...form, description: e.target.value })}/><select className={cx} value={form.priority ?? 'normal'} onChange={(e) => setForm({ ...form, priority: e.target.value })}>{['low','normal','high','urgent'].map((x)=><option key={x}>{x}</option>)}</select><input className={cx} type="datetime-local" value={form.dueAt ?? ''} onChange={(e) => setForm({ ...form, dueAt: e.target.value })}/><button className={btn} disabled={busy}>Create task</button></form><RecordTable rows={visibleRows} columns={['title','status','priority','due_at','assigned_to']} onAction={(row) => { const next = row.status === 'open' ? 'in_progress' : row.status === 'in_progress' ? 'completed' : 'open'; void submit('task-save', { ...row, status: next, customerId: row.customer_id, assignedTo: row.assigned_to, dueAt: row.due_at }); }}/></>}

        {view === 'contacts' && <><form className="mt-5 grid gap-3 rounded-2xl bg-[#FAF8EF] p-4 sm:grid-cols-3" onSubmit={(e) => { e.preventDefault(); void submit('contact-save', form); }}><h2 className="sm:col-span-3 font-semibold">Add a support contact</h2><input className={cx} placeholder="Name" value={form.name ?? ''} onChange={(e)=>setForm({...form,name:e.target.value})}/><input className={cx} type="email" placeholder="Email" required value={form.email ?? ''} onChange={(e)=>setForm({...form,email:e.target.value})}/><input className={cx} placeholder="How they contacted us" value={form.source ?? 'support'} onChange={(e)=>setForm({...form,source:e.target.value})}/><button className={btn} disabled={busy}>Save contact</button></form><RecordTable rows={visibleRows} columns={['name','email','source','created_at']}/></>}

        {view === 'tickets' && <><form className="mt-5 grid gap-3 rounded-2xl bg-[#FAF8EF] p-4 sm:grid-cols-2" onSubmit={(e)=>{e.preventDefault();void submit('ticket-save',form);}}><h2 className="sm:col-span-2 font-semibold">Create or update a support ticket</h2><input className={cx} placeholder="Subject" required value={form.subject ?? ''} onChange={(e)=>setForm({...form,subject:e.target.value})}/><select className={cx} value={form.customerId ?? ''} onChange={(e)=>setForm({...form,customerId:e.target.value})}><option value="">No customer linked</option>{customers.map((c)=><option value={c.id} key={c.id}>{c.email}</option>)}</select><select className={cx} value={form.status ?? 'open'} onChange={(e)=>setForm({...form,status:e.target.value})}>{['open','in_progress','waiting','resolved','closed'].map((x)=><option key={x}>{x}</option>)}</select><select className={cx} value={form.priority ?? 'normal'} onChange={(e)=>setForm({...form,priority:e.target.value})}>{['low','normal','high','urgent'].map((x)=><option key={x}>{x}</option>)}</select><input className={`${cx} sm:col-span-2`} placeholder="Attachment links (https://…), comma separated" value={form.attachmentText ?? ''} onChange={(e)=>setForm({...form,attachmentText:e.target.value})}/><textarea className={`${cx} sm:col-span-2`} placeholder="Internal note" value={form.message ?? ''} onChange={(e)=>setForm({...form,message:e.target.value})}/><button className={btn} disabled={busy}>Save ticket</button><p className="self-center text-xs text-[#697565]">Email inbox sync and outbound email need a mail provider connection.</p></form><RecordTable rows={visibleRows} columns={['subject','description','status','priority','customer_id','created_at']} resolve={person} onAction={(row)=>void submit('ticket-save',{...row,customerId:row.customer_id,contactId:row.contact_id,assignedTo:row.assigned_to,attachmentUrls:row.attachment_urls,escalate:true})} actionLabel="Escalate"/></>}

        {view === 'venues' && <><p className="mt-4 max-w-3xl text-sm leading-6 text-[#64705F]">Staff-added venues appear in the public directory immediately. Community suggestions remain pending until reviewed.</p><form className="mt-5 grid gap-3 rounded-2xl bg-[#FAF8EF] p-4 sm:grid-cols-2" onSubmit={(event)=>{event.preventDefault();void submit('venue-save',{id:form.id,name:form.name,cityId:form.cityId,neighborhood:form.neighborhood,category:form.category,description:form.description,safetyTags:String(form.safetyTagsText??'').split(',').map((tag)=>tag.trim()).filter(Boolean)});}}><h2 className="sm:col-span-2 font-semibold">{form.id?'Edit Safe Space venue':'Add a Safe Space venue'}</h2><input className={cx} placeholder="Venue name" required maxLength={160} value={form.name??''} onChange={(event)=>setForm({...form,name:event.target.value})}/><select className={cx} required value={form.cityId??''} onChange={(event)=>setForm({...form,cityId:event.target.value})}><option value="">Choose a launch city</option>{CRM_CITIES.map((city)=><option key={city.id} value={city.id}>{city.name}</option>)}</select><input className={cx} placeholder="Neighbourhood" required maxLength={160} value={form.neighborhood??''} onChange={(event)=>setForm({...form,neighborhood:event.target.value})}/><input className={cx} placeholder="Category" required maxLength={100} value={form.category??''} onChange={(event)=>setForm({...form,category:event.target.value})}/><input className={cx} placeholder="Safety tags, comma separated" value={form.safetyTagsText??''} onChange={(event)=>setForm({...form,safetyTagsText:event.target.value})}/><textarea className={`${cx} sm:col-span-2`} placeholder="Description" maxLength={1200} value={form.description??''} onChange={(event)=>setForm({...form,description:event.target.value})}/><div className="flex gap-2 sm:col-span-2"><button className={btn} disabled={busy}>{form.id?'Save venue':'Publish venue'}</button>{form.id&&<button type="button" className="min-h-10 rounded-full border border-[#183A1D]/15 px-4 text-sm font-semibold" onClick={()=>setForm({})}>Cancel edit</button>}</div></form><div className="mt-5 overflow-x-auto"><table className="w-full min-w-[780px] text-left text-sm"><thead className="border-b border-[#183A1D]/10 text-xs text-[#677364]"><tr>{['name','city_id','neighborhood','category','moderation_status','created_at'].map((column)=><th key={column} className="p-3">{column.replaceAll('_',' ')}</th>)}<th className="p-3">Actions</th></tr></thead><tbody>{visibleRows.map((row)=><tr key={row.id} className="border-b border-[#183A1D]/[.07]"><td className="p-3">{row.name}</td><td className="p-3">{row.city_id}</td><td className="p-3">{row.neighborhood}</td><td className="p-3">{row.category}</td><td className="p-3">{row.moderation_status}</td><td className="p-3">{row.created_at?new Date(row.created_at).toLocaleDateString():'—'}</td><td className="p-3"><div className="flex flex-wrap gap-2"><button className="text-xs font-semibold underline" onClick={()=>setForm({id:row.id,name:row.name,cityId:row.city_id,neighborhood:row.neighborhood,category:row.category,description:row.description,safetyTagsText:(row.safety_tags??[]).join(', ')})}>Edit</button>{row.moderation_status!=='approved'&&<button className="text-xs font-semibold underline" onClick={()=>void submit('moderate-venue',{id:row.id,status:'approved'})}>Approve</button>}{row.moderation_status==='approved'&&<button className="text-xs font-semibold underline" onClick={()=>void submit('moderate-venue',{id:row.id,status:'rejected'})}>Unpublish</button>}<button className="text-xs font-semibold text-[#984b3c] underline" onClick={()=>{if(window.confirm(`Delete ${row.name}?`))void submit('venue-delete',{id:row.id});}}>Delete</button></div></td></tr>)}</tbody></table></div></>}

        {view === 'plans' && <>
          <p className="mt-4 max-w-3xl text-sm leading-6 text-[#64705F]">Plans and paid events remain hidden until approved. Changes to live plans return them to review; cancelled plans and ticket payments remain visible here.</p>
          <div className="mt-5 overflow-x-auto">
            <table className="w-full min-w-[900px] text-left text-sm">
              <thead className="border-b border-[#183A1D]/10 text-xs text-[#677364]">
                <tr>{['title','city_id','host_name','starts_at_label','ticket_price_pence','moderation_status','created_at'].map((column)=><th key={column} className="p-3">{column.replaceAll('_',' ')}</th>)}<th className="p-3">Moderation</th></tr>
              </thead>
              <tbody>
                {visibleRows.map((row) => {
                  const cancelled = Boolean(row.host_cancelled_at);
                  return (
                    <tr key={row.id} className="border-b border-[#183A1D]/[.07]">
                      <td className="p-3">{row.title}</td>
                      <td className="p-3">{row.city_id}</td>
                      <td className="p-3">{row.host_name}</td>
                      <td className="p-3">{row.starts_at_label}</td>
                      <td className="p-3">{typeof row.ticket_price_pence === 'number' ? formatGbp(row.ticket_price_pence) : 'Free'}</td>
                      <td className="p-3">{cancelled ? 'Cancelled by host' : row.moderation_status}</td>
                      <td className="p-3">{row.created_at ? new Date(String(row.created_at)).toLocaleDateString() : '—'}</td>
                      <td className="p-3">
                        {!cancelled && <div className="flex gap-2">
                          <button className="text-xs font-semibold underline" onClick={()=>void submit('moderate-plan',{id:row.id,status:'approved'})}>Approve</button>
                          <button className="text-xs font-semibold text-[#984b3c] underline" onClick={()=>void submit('moderate-plan',{id:row.id,status:'rejected'})}>Reject</button>
                        </div>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>}

        {view === 'billing' && <div className="mt-5 space-y-8">
          <div className="grid gap-4 xl:grid-cols-2">
            <form className="grid gap-3 rounded-2xl bg-[#FAF8EF] p-4" onSubmit={(event)=>{event.preventDefault();void submit('subscription-create',{userId:form.subscriptionUserId,interval:form.subscriptionInterval??'month'});}}>
              <h2 className="font-semibold">Start a Supporter subscription</h2>
              <select className={cx} required value={form.subscriptionUserId??''} onChange={(event)=>setForm({...form,subscriptionUserId:event.target.value})}><option value="">Choose a member</option>{customers.map((customer)=><option key={customer.id} value={customer.id}>{customer.email}</option>)}</select>
              <select className={cx} value={form.subscriptionInterval??'month'} onChange={(event)=>setForm({...form,subscriptionInterval:event.target.value})}><option value="month">£4.99 monthly</option><option value="year">£39.99 yearly</option></select>
              <button className={btn} disabled={busy}>Create secure checkout link</button>
            </form>
            <form className="grid gap-3 rounded-2xl bg-[#FAF8EF] p-4" onSubmit={(event)=>{event.preventDefault();void submit('payment-checkout',{userId:form.paymentUserId,pricingMode:form.paymentMode??'catalog',productId:form.productId,amount:form.amount,description:form.paymentDescription});}}>
              <h2 className="font-semibold">Create a one-time payment</h2>
              <select className={cx} required value={form.paymentUserId??''} onChange={(event)=>setForm({...form,paymentUserId:event.target.value})}><option value="">Choose a member</option>{customers.map((customer)=><option key={customer.id} value={customer.id}>{customer.email}</option>)}</select>
              <select className={cx} value={form.paymentMode??'catalog'} onChange={(event)=>setForm({...form,paymentMode:event.target.value})}><option value="catalog">Stripe catalog price</option><option value="custom">Enter amount</option></select>
              {form.paymentMode==='custom'?<><input className={cx} type="number" min="0.01" max="10000" step="0.01" required placeholder="Amount in GBP (up to £10,000)" value={form.amount??''} onChange={(event)=>setForm({...form,amount:event.target.value})}/><input className={cx} required maxLength={160} placeholder="Payment description" value={form.paymentDescription??''} onChange={(event)=>setForm({...form,paymentDescription:event.target.value})}/></>:<select className={cx} required value={form.productId??''} onChange={(event)=>setForm({...form,productId:event.target.value})}><option value="">Choose an active one-time product</option>{products.map((product)=><option key={product.id} value={product.id}>{product.name}</option>)}</select>}
              <button className={btn} disabled={busy}>Create secure checkout link</button>
            </form>
          </div>
          {checkoutUrl&&<p role="status" className="rounded-xl bg-[#E8F0DB] p-3 text-sm">Secure Stripe Checkout is ready. <a className="font-semibold underline" href={checkoutUrl} target="_blank" rel="noreferrer">Open checkout</a></p>}
          <section><h2 className="font-serif text-2xl">Supporter subscriptions</h2><div className="mt-3 overflow-x-auto"><table className="w-full min-w-[750px] text-left text-sm"><thead className="border-b border-[#183A1D]/10 text-xs text-[#677364]"><tr><th className="p-3">Member</th><th className="p-3">Status</th><th className="p-3">Period ends</th><th className="p-3">Cancellation</th><th className="p-3">Change interval</th><th className="p-3">Actions</th></tr></thead><tbody>{visibleRows.map((row)=><tr key={row.user_id} className="border-b border-[#183A1D]/[.07]"><td className="p-3">{row.customer?.displayName||row.customer?.email||row.user_id}<span className="block text-xs text-[#758070]">{row.customer?.email}</span></td><td className="p-3">{row.status}</td><td className="p-3">{row.current_period_end?new Date(row.current_period_end).toLocaleDateString():'—'}</td><td className="p-3">{row.cancel_at_period_end?'Scheduled to cancel':'Renews'}</td><td className="p-3"><select className="rounded-lg border border-[#183A1D]/15 bg-white px-2 py-1 text-xs" aria-label={`New billing interval for ${row.customer?.email||row.user_id}`} value={row.nextInterval??''} onChange={(event)=>updateRow(row.user_id,{nextInterval:event.target.value})}><option value="">Choose</option><option value="month">Monthly</option><option value="year">Yearly</option></select><button className="ml-2 text-xs font-semibold underline" disabled={!row.nextInterval||busy} onClick={()=>void submit('subscription-update',{userId:row.user_id,operation:'change',interval:row.nextInterval})}>Apply</button></td><td className="p-3">{row.cancel_at_period_end?<button className="text-xs font-semibold underline" onClick={()=>void submit('subscription-update',{userId:row.user_id,operation:'resume'})}>Resume</button>:<button className="text-xs font-semibold text-[#984b3c] underline" onClick={()=>{if(window.confirm('Schedule this subscription to cancel at the end of its paid period?'))void submit('subscription-update',{userId:row.user_id,operation:'cancel'});}}>Cancel at period end</button>}</td></tr>)}</tbody></table></div></section>
          <section><h2 className="font-serif text-2xl">Payment history</h2><div className="mt-3 overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm"><thead className="border-b border-[#183A1D]/10 text-xs text-[#677364]"><tr><th className="p-3">Member</th><th className="p-3">Description</th><th className="p-3">Amount</th><th className="p-3">Type</th><th className="p-3">Status</th><th className="p-3">Date</th><th className="p-3">Action</th></tr></thead><tbody>{payments.filter((payment)=>JSON.stringify(payment).toLowerCase().includes(search.toLowerCase())).map((payment)=><tr key={payment.id} className="border-b border-[#183A1D]/[.07]"><td className="p-3">{payment.customer?.email||'Deleted account'}</td><td className="p-3">{payment.description}</td><td className="p-3">{formatGbp(payment.amount_total??0)}</td><td className="p-3">{payment.source==='one_time'?'One-time':'Supporter'}</td><td className="p-3">{payment.status}</td><td className="p-3">{payment.created_at?new Date(payment.created_at).toLocaleDateString():'—'}</td><td className="p-3">{['paid','refund_pending','partially_refunded'].includes(String(payment.status))&&payment.stripe_payment_intent_id&&<button className="text-xs font-semibold text-[#984b3c] underline" onClick={()=>{if(window.confirm(`Refund the remaining amount for ${formatGbp(payment.amount_total??0)}?`))void submit('payment-refund',{paymentId:payment.id});}}>Refund</button>}</td></tr>)}</tbody></table></div></section>
        </div>}

        {view === 'team' && <><div className="mt-5 grid gap-2">{visibleRows.map((member)=><div key={member.user_id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#FAF8EF] p-3"><div><strong className="text-sm">{person(member.user_id)}</strong><p className="text-xs text-[#73806E]">{member.role}</p></div><select className="w-auto rounded-full border border-[#183A1D]/20 bg-white px-3 py-2 text-xs" value={member.role} onChange={(e)=>void submit('staff-role',{userId:member.user_id,role:e.target.value})}><option>admin</option><option>staff</option><option>support</option><option value="remove">Remove access</option></select></div>)}
          <form className="mt-4 grid gap-2 rounded-2xl border border-[#183A1D]/10 p-4 sm:grid-cols-[1fr_auto_auto]" onSubmit={(e)=>{e.preventDefault();void submit('staff-role',{userId:form.userId,role:form.role??'staff'});}}><h2 className="sm:col-span-3 font-semibold">Grant staff access to an existing account</h2><select className={cx} required value={form.userId??''} onChange={(e)=>setForm({...form,userId:e.target.value})}><option value="">Choose a customer account</option>{customers.map((c)=><option key={c.id} value={c.id}>{c.email}</option>)}</select><select className={cx} value={form.role??'staff'} onChange={(e)=>setForm({...form,role:e.target.value})}><option>staff</option><option>support</option><option>admin</option></select><button className={btn} disabled={busy}>Grant access</button></form></div></>}

        {view === 'products' && <><form className="mt-5 grid gap-3 rounded-2xl bg-[#FAF8EF] p-4 sm:grid-cols-3" onSubmit={(e)=>{e.preventDefault();void submit('product-save',form);}}><h2 className="sm:col-span-3 font-semibold">Add a product or plan</h2><input className={cx} placeholder="Name" required value={form.name??''} onChange={(e)=>setForm({...form,name:e.target.value})}/><input className={cx} placeholder="Stripe price ID (optional)" value={form.priceId??''} onChange={(e)=>setForm({...form,priceId:e.target.value})}/><input className={cx} placeholder="Description" value={form.description??''} onChange={(e)=>setForm({...form,description:e.target.value})}/><button className={btn} disabled={busy}>Save product</button></form><RecordTable rows={visibleRows} columns={['name','description','stripe_price_id','active']} /></>}

        {view === 'audit' && <RecordTable rows={visibleRows} columns={['action','entity_type','entity_id','actor_id','created_at','details']}/>}

        {view === 'chat' && <><div className="mt-5 max-h-[55vh] space-y-2 overflow-y-auto rounded-xl bg-[#FAF8EF] p-4">{visibleRows.map((message)=><article key={message.id} className="rounded-xl bg-white p-3"><p className="text-xs font-bold">{message.sender_name}<time className="ml-2 font-normal text-[#788174]">{message.created_at?new Date(message.created_at).toLocaleString():''}</time></p><p className="mt-1 whitespace-pre-wrap text-sm">{message.content}</p></article>)}{!rows.length && <p className="text-sm text-[#697565]">Team messages will appear here.</p>}</div><form className="mt-3 flex gap-2" onSubmit={(e)=>{e.preventDefault();void submit('team-chat',{content:chatText}).then((result)=>{if(result)setChatText('');});}}><input className={cx} value={chatText} onChange={(e)=>setChatText(e.target.value)} placeholder="Message your team…" required/><button className={btn} disabled={busy}>Send</button></form></>}

        {loading && <p role="status" className="mt-6 flex items-center gap-2 text-sm text-[#687563]"><LoaderCircle size={16} className="animate-spin"/>Loading {title.toLowerCase()}…</p>}
        {!loading && !rows.length && !['chat'].includes(view) && <p className="mt-7 rounded-xl bg-[#FAF8EF] p-5 text-sm text-[#667260]">Nothing here yet.</p>}
      </section>
    </div>
    {form.kind && <div role="presentation" className="fixed inset-0 z-50 grid place-items-center bg-[#102814]/45 p-4" onMouseDown={(event)=>{if(event.target===event.currentTarget)setForm({});}}><form role="dialog" aria-modal="true" aria-labelledby="crm-dialog-title" className="w-full max-w-md space-y-4 rounded-2xl bg-white p-6 shadow-xl" onSubmit={(event)=>{event.preventDefault();void submit(form.kind==='invite'?'invite':'customer-profile-save',form);}}><h2 id="crm-dialog-title" className="font-serif text-2xl">{form.kind==='invite'?'Invite a customer':'Edit member contact details'}</h2>{form.kind==='invite'?<label className="block text-sm font-semibold">Email<input type="email" className={`${cx} mt-2`} required value={form.email??''} onChange={(event)=>setForm({...form,email:event.target.value})}/></label>:<div className="space-y-3"><label className="block text-sm font-semibold">Display name<input className={`${cx} mt-2`} maxLength={80} value={form.displayName??''} onChange={(event)=>setForm({...form,displayName:event.target.value})}/></label><label className="block text-sm font-semibold">Email<input type="email" className={`${cx} mt-2`} required value={form.email??''} onChange={(event)=>setForm({...form,email:event.target.value})}/></label><label className="block text-sm font-semibold">Phone<input type="tel" className={`${cx} mt-2`} maxLength={40} value={form.phone??''} onChange={(event)=>setForm({...form,phone:event.target.value})}/></label><label className="block text-sm font-semibold">Pronouns<input className={`${cx} mt-2`} maxLength={40} value={form.pronouns??''} onChange={(event)=>setForm({...form,pronouns:event.target.value})}/></label></div>}<div className="flex justify-end gap-2"><button type="button" className="rounded-full border px-4 py-2 text-sm" onClick={()=>setForm({})}>Cancel</button><button className={btn} disabled={busy}>{form.kind==='invite'?'Send invitation':'Save details'}</button></div></form></div>}
  </main>;
}

function RecordTable({ rows, columns, onAction, actionLabel = 'Update status', resolve }: { rows: RecordRow[]; columns: string[]; onAction?: (row: RecordRow) => void; actionLabel?: string; resolve?: (id?: unknown) => string }) {
  return <div className="mt-5 overflow-x-auto"><table className="w-full min-w-[680px] text-left text-sm"><thead className="border-b border-[#183A1D]/10 text-xs text-[#677364]"><tr>{columns.map((column)=><th key={column} className="p-3 font-semibold">{column.replaceAll('_',' ')}</th>)}{onAction&&<th className="p-3">Action</th>}</tr></thead><tbody>{rows.map((row)=><tr key={row.id} className="border-b border-[#183A1D]/[.07] align-top">{columns.map((column)=><td key={column} className="max-w-64 break-words p-3 text-xs">{column.endsWith('_id')&&resolve?resolve(row[column]):typeof row[column]==='object'&&row[column]!==null?JSON.stringify(row[column]):String(row[column]??'—')}</td>)}{onAction&&<td className="p-3"><button className="text-xs font-semibold underline" onClick={()=>onAction(row)}>{actionLabel}</button></td>}</tr>)}</tbody></table></div>;
}
