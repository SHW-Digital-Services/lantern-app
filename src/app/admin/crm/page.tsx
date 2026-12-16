'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, ClipboardList, Contact, Download, LifeBuoy, MapPin, MessageCircle, Package, ShieldCheck, Users, UserPlus, LoaderCircle, Search, ClipboardCheck } from 'lucide-react';

type View = 'customers' | 'tasks' | 'contacts' | 'tickets' | 'venues' | 'plans' | 'team' | 'products' | 'audit' | 'chat';
type RecordRow = Record<string, any>;
const NAV: { id: View; label: string; icon: typeof Users }[] = [
  { id: 'customers', label: 'Customers', icon: Users }, { id: 'tasks', label: 'Tasks', icon: ClipboardList },
  { id: 'contacts', label: 'Contacts', icon: Contact }, { id: 'tickets', label: 'Support inbox', icon: LifeBuoy },
  { id: 'venues', label: 'Safe spaces', icon: MapPin }, { id: 'plans', label: 'Plan moderation', icon: ClipboardCheck },
  { id: 'team', label: 'Team access', icon: ShieldCheck }, { id: 'products', label: 'Products', icon: Package },
  { id: 'audit', label: 'Audit log', icon: ClipboardList }, { id: 'chat', label: 'Team chat', icon: MessageCircle },
];
const sectionFor: Record<View, string> = { customers: 'customers', tasks: 'tasks', contacts: 'contacts', tickets: 'tickets', venues: 'venues', plans: 'plans', team: 'staff', products: 'products', audit: 'audit', chat: 'chat' };
const cx = 'w-full rounded-xl border border-[#183A1D]/15 bg-white px-3 py-2.5 text-sm text-[#183A1D] outline-none focus:border-[#2A721D] focus:ring-2 focus:ring-[#2A721D]/15';
const btn = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-full bg-[#183A1D] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#2A721D] disabled:cursor-not-allowed disabled:opacity-60';

export default function CrmPage() {
  const [view, setView] = useState<View>('customers');
  const [rows, setRows] = useState<RecordRow[]>([]);
  const [customers, setCustomers] = useState<RecordRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [search, setSearch] = useState('');
  const [form, setForm] = useState<RecordRow>({});
  const [chatText, setChatText] = useState('');

  const load = useCallback(async (selected: View = view) => {
    setLoading(true); setError('');
    try {
      const response = await fetch(`/api/crm?view=${sectionFor[selected]}`, { cache: 'no-store' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? 'Unable to load this CRM section.');
      const list = data[sectionFor[selected]] ?? [];
      setRows(list);
      if (selected === 'team' || selected === 'tasks' || selected === 'tickets') {
        const people = await fetch('/api/crm?view=customers', { cache: 'no-store' });
        if (people.ok) setCustomers((await people.json()).customers ?? []);
      }
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to load CRM.'); }
    finally { setLoading(false); }
  }, [view]);

  useEffect(() => { void load(view); }, [load, view]);

  async function submit(action: string, payload: RecordRow) {
    setBusy(true); setError(''); setNotice('');
    try {
      const response = await fetch('/api/crm', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, ...payload }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? 'Could not save this change.');
      setNotice('Saved.'); setForm({}); await load(view); return data;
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
  const person = (id?: string | null) => customers.find((customer) => customer.id === id)?.email ?? '—';
  const updateRow = (id: string, patch: RecordRow) => setRows((current) => current.map((item) => item.id === id ? { ...item, ...patch } : item));

  return <main className="min-h-screen bg-[#FAF8EF] text-[#183A1D]">
    <header className="border-b border-[#183A1D]/10 bg-white/75 px-5 py-4 sm:px-8">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4">
        <div><Link href="/" className="text-lg font-bold tracking-tight">lantern<span className="text-[#D69332]">.</span> <span className="ml-2 text-sm font-medium text-[#61705C]">Operations</span></Link><p className="mt-1 text-xs text-[#677364]">Private workspace for Lantern staff</p></div>
        <Link href="/community" className="inline-flex items-center gap-2 rounded-full border border-[#183A1D]/15 px-4 py-2 text-xs font-semibold hover:bg-[#E8F0DB]"><ArrowLeft size={15}/> Back to community</Link>
      </div>
    </header>
    <div className="mx-auto grid max-w-7xl gap-5 px-4 py-6 sm:px-7 lg:grid-cols-[220px_minmax(0,1fr)]">
      <nav aria-label="CRM sections" className="grid grid-cols-2 gap-1 self-start rounded-2xl border border-[#183A1D]/10 bg-white p-2 sm:grid-cols-3 lg:sticky lg:top-5 lg:block lg:space-y-1">
        {NAV.map(({ id, label, icon: Icon }) => <button key={id} onClick={() => { setView(id); setSearch(''); setNotice(''); }} aria-current={view === id ? 'page' : undefined} className={`flex min-h-10 w-full items-center gap-2 rounded-xl px-3 text-left text-xs font-semibold transition ${view === id ? 'bg-[#E8F0DB] text-[#183A1D]' : 'text-[#596655] hover:bg-[#FAF8EF]'}`}><Icon size={15}/>{label}</button>)}
      </nav>

      <section className="min-w-0 rounded-2xl border border-[#183A1D]/10 bg-white p-4 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4"><div><p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#688052]">Lantern CRM</p><h1 className="mt-1 font-serif text-3xl">{title}</h1></div>
          <div className="flex flex-wrap gap-2">
            {view === 'customers' && <><button className={btn} onClick={() => void exportSelected()}><Download size={15}/> Export selected</button><button className="inline-flex min-h-10 items-center gap-2 rounded-full border border-[#183A1D]/15 px-4 text-sm font-semibold hover:bg-[#E8F0DB]" onClick={() => setForm({ kind: 'invite' })}><UserPlus size={15}/> Invite customer</button></>}
            <button className="min-h-10 rounded-full border border-[#183A1D]/15 px-4 text-sm font-semibold hover:bg-[#E8F0DB]" onClick={() => void load()}>Refresh</button>
          </div>
        </div>

        {error && <p role="alert" className="mt-4 rounded-xl bg-[#F9ECE8] p-3 text-sm text-[#853F32]">{error}</p>}
        {notice && <p role="status" className="mt-4 rounded-xl bg-[#E8F0DB] p-3 text-sm">{notice}</p>}
        {!['audit', 'chat'].includes(view) && <label className="relative mt-5 block max-w-md"><Search size={16} className="absolute left-3 top-3 text-[#73806E]"/><input className={`${cx} pl-9`} value={search} onChange={(event) => setSearch(event.target.value)} placeholder={`Search ${title.toLowerCase()}…`} aria-label={`Search ${title.toLowerCase()}`}/></label>}

        {view === 'customers' && <div className="mt-5 overflow-x-auto"><table className="w-full min-w-[700px] text-left text-sm"><thead className="border-b border-[#183A1D]/10 text-xs text-[#677364]"><tr><th className="p-3"><span className="sr-only">Export</span></th><th className="p-3">Name</th><th className="p-3">Email</th><th className="p-3">Created</th><th className="p-3">Supporter</th><th className="p-3">Actions</th></tr></thead><tbody>{visibleRows.map((row) => <tr className="border-b border-[#183A1D]/[.07]" key={row.id}><td className="p-3"><input type="checkbox" checked={!!row.selected} onChange={(e) => updateRow(row.id, { selected: e.target.checked })} aria-label={`Select ${row.email} for export`}/></td><td className="p-3">{row.displayName || '—'}<span className="block text-xs text-[#758070]">{row.pronouns}</span></td><td className="p-3">{row.email}</td><td className="p-3">{row.createdAt ? new Date(row.createdAt).toLocaleDateString() : '—'}</td><td className="p-3">{row.membership?.status ?? 'Free'}</td><td className="p-3"><div className="flex gap-2"><button className="text-xs font-semibold underline" onClick={() => setForm({ kind: 'email', userId: row.id, email: row.email })}>Change email</button><button className="text-xs font-semibold text-[#984b3c] underline" onClick={async () => { if (window.confirm(`Delete the Lantern account for ${row.email}?`)) await submit('delete-customer', { userId: row.id }); }}>Delete</button></div></td></tr>)}</tbody></table></div>}

        {view === 'tasks' && <><form className="mt-5 grid gap-3 rounded-2xl bg-[#FAF8EF] p-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); void submit('task-save', form); }}><h2 className="sm:col-span-2 font-semibold">New customer task</h2><input className={cx} placeholder="Task title" value={form.title ?? ''} onChange={(e) => setForm({ ...form, title: e.target.value })} required/><select className={cx} value={form.customerId ?? ''} onChange={(e) => setForm({ ...form, customerId: e.target.value })}><option value="">No linked customer</option>{customers.map((c) => <option value={c.id} key={c.id}>{c.email}</option>)}</select><textarea className={`${cx} sm:col-span-2`} placeholder="Description" value={form.description ?? ''} onChange={(e) => setForm({ ...form, description: e.target.value })}/><select className={cx} value={form.priority ?? 'normal'} onChange={(e) => setForm({ ...form, priority: e.target.value })}>{['low','normal','high','urgent'].map((x)=><option key={x}>{x}</option>)}</select><input className={cx} type="datetime-local" value={form.dueAt ?? ''} onChange={(e) => setForm({ ...form, dueAt: e.target.value })}/><button className={btn} disabled={busy}>Create task</button></form><RecordTable rows={visibleRows} columns={['title','status','priority','due_at','assigned_to']} onAction={(row) => { const next = row.status === 'open' ? 'in_progress' : row.status === 'in_progress' ? 'completed' : 'open'; void submit('task-save', { ...row, status: next, customerId: row.customer_id, assignedTo: row.assigned_to, dueAt: row.due_at }); }}/></>}

        {view === 'contacts' && <><form className="mt-5 grid gap-3 rounded-2xl bg-[#FAF8EF] p-4 sm:grid-cols-3" onSubmit={(e) => { e.preventDefault(); void submit('contact-save', form); }}><h2 className="sm:col-span-3 font-semibold">Add a support contact</h2><input className={cx} placeholder="Name" value={form.name ?? ''} onChange={(e)=>setForm({...form,name:e.target.value})}/><input className={cx} type="email" placeholder="Email" required value={form.email ?? ''} onChange={(e)=>setForm({...form,email:e.target.value})}/><input className={cx} placeholder="How they contacted us" value={form.source ?? 'support'} onChange={(e)=>setForm({...form,source:e.target.value})}/><button className={btn} disabled={busy}>Save contact</button></form><RecordTable rows={visibleRows} columns={['name','email','source','created_at']}/></>}

        {view === 'tickets' && <><form className="mt-5 grid gap-3 rounded-2xl bg-[#FAF8EF] p-4 sm:grid-cols-2" onSubmit={(e)=>{e.preventDefault();void submit('ticket-save',form);}}><h2 className="sm:col-span-2 font-semibold">Create or update a support ticket</h2><input className={cx} placeholder="Subject" required value={form.subject ?? ''} onChange={(e)=>setForm({...form,subject:e.target.value})}/><select className={cx} value={form.customerId ?? ''} onChange={(e)=>setForm({...form,customerId:e.target.value})}><option value="">No customer linked</option>{customers.map((c)=><option value={c.id} key={c.id}>{c.email}</option>)}</select><select className={cx} value={form.status ?? 'open'} onChange={(e)=>setForm({...form,status:e.target.value})}>{['open','in_progress','waiting','resolved','closed'].map((x)=><option key={x}>{x}</option>)}</select><select className={cx} value={form.priority ?? 'normal'} onChange={(e)=>setForm({...form,priority:e.target.value})}>{['low','normal','high','urgent'].map((x)=><option key={x}>{x}</option>)}</select><input className={`${cx} sm:col-span-2`} placeholder="Attachment links (https://…), comma separated" value={form.attachmentText ?? ''} onChange={(e)=>setForm({...form,attachmentText:e.target.value})}/><textarea className={`${cx} sm:col-span-2`} placeholder="Internal note" value={form.message ?? ''} onChange={(e)=>setForm({...form,message:e.target.value})}/><button className={btn} disabled={busy}>Save ticket</button><p className="self-center text-xs text-[#697565]">Email inbox sync and outbound email need a mail provider connection.</p></form><RecordTable rows={visibleRows} columns={['subject','status','priority','customer_id','created_at']} resolve={person} onAction={(row)=>void submit('ticket-save',{...row,customerId:row.customer_id,contactId:row.contact_id,assignedTo:row.assigned_to,attachmentUrls:row.attachment_urls,escalate:true})} actionLabel="Escalate"/></>}

        {view === 'venues' && <><p className="mt-4 max-w-3xl text-sm leading-6 text-[#64705F]">Review community suggested venues. Approved safe-space listings appear in the community directory.</p><RecordTable rows={visibleRows} columns={['name','city_id','neighborhood','category','moderation_status','created_at']} onAction={(row)=>void submit('moderate-venue',{id:row.id,status:row.moderation_status==='approved'?'rejected':'approved'})} actionLabel="Toggle approval"/></>}

        {view === 'plans' && <><p className="mt-4 max-w-3xl text-sm leading-6 text-[#64705F]">Plans are held for review before they appear in community discovery.</p><RecordTable rows={visibleRows} columns={['title','city_id','host_name','starts_at_label','moderation_status','created_at']} onAction={(row)=>void submit('moderate-plan',{id:row.id,status:row.moderation_status==='approved'?'rejected':'approved'})} actionLabel="Toggle approval"/></>}

        {view === 'team' && <><div className="mt-5 grid gap-2">{visibleRows.map((member)=><div key={member.user_id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#FAF8EF] p-3"><div><strong className="text-sm">{person(member.user_id)}</strong><p className="text-xs text-[#73806E]">{member.role}</p></div><select className="w-auto rounded-full border border-[#183A1D]/20 bg-white px-3 py-2 text-xs" value={member.role} onChange={(e)=>void submit('staff-role',{userId:member.user_id,role:e.target.value})}><option>admin</option><option>staff</option><option>support</option><option value="remove">Remove access</option></select></div>)}
          <form className="mt-4 grid gap-2 rounded-2xl border border-[#183A1D]/10 p-4 sm:grid-cols-[1fr_auto_auto]" onSubmit={(e)=>{e.preventDefault();void submit('staff-role',{userId:form.userId,role:form.role??'staff'});}}><h2 className="sm:col-span-3 font-semibold">Grant staff access to an existing account</h2><select className={cx} required value={form.userId??''} onChange={(e)=>setForm({...form,userId:e.target.value})}><option value="">Choose a customer account</option>{customers.map((c)=><option key={c.id} value={c.id}>{c.email}</option>)}</select><select className={cx} value={form.role??'staff'} onChange={(e)=>setForm({...form,role:e.target.value})}><option>staff</option><option>support</option><option>admin</option></select><button className={btn} disabled={busy}>Grant access</button></form></div></>}

        {view === 'products' && <><form className="mt-5 grid gap-3 rounded-2xl bg-[#FAF8EF] p-4 sm:grid-cols-3" onSubmit={(e)=>{e.preventDefault();void submit('product-save',form);}}><h2 className="sm:col-span-3 font-semibold">Add a product or plan</h2><input className={cx} placeholder="Name" required value={form.name??''} onChange={(e)=>setForm({...form,name:e.target.value})}/><input className={cx} placeholder="Stripe price ID (optional)" value={form.priceId??''} onChange={(e)=>setForm({...form,priceId:e.target.value})}/><input className={cx} placeholder="Description" value={form.description??''} onChange={(e)=>setForm({...form,description:e.target.value})}/><button className={btn} disabled={busy}>Save product</button></form><RecordTable rows={visibleRows} columns={['name','description','stripe_price_id','active']} /></>}

        {view === 'audit' && <RecordTable rows={visibleRows} columns={['action','entity_type','entity_id','actor_id','created_at','details']}/>}

        {view === 'chat' && <><div className="mt-5 max-h-[55vh] space-y-2 overflow-y-auto rounded-xl bg-[#FAF8EF] p-4">{visibleRows.map((message)=><article key={message.id} className="rounded-xl bg-white p-3"><p className="text-xs font-bold">{message.sender_name}<time className="ml-2 font-normal text-[#788174]">{new Date(message.created_at).toLocaleString()}</time></p><p className="mt-1 whitespace-pre-wrap text-sm">{message.content}</p></article>)}{!rows.length && <p className="text-sm text-[#697565]">Team messages will appear here.</p>}</div><form className="mt-3 flex gap-2" onSubmit={(e)=>{e.preventDefault();void submit('team-chat',{content:chatText}).then((result)=>{if(result)setChatText('');});}}><input className={cx} value={chatText} onChange={(e)=>setChatText(e.target.value)} placeholder="Message your team…" required/><button className={btn} disabled={busy}>Send</button></form></>}

        {loading && <p role="status" className="mt-6 flex items-center gap-2 text-sm text-[#687563]"><LoaderCircle size={16} className="animate-spin"/>Loading {title.toLowerCase()}…</p>}
        {!loading && !rows.length && !['chat'].includes(view) && <p className="mt-7 rounded-xl bg-[#FAF8EF] p-5 text-sm text-[#667260]">Nothing here yet.</p>}
      </section>
    </div>
    {form.kind && <div role="presentation" className="fixed inset-0 z-50 grid place-items-center bg-[#102814]/45 p-4" onMouseDown={(event)=>{if(event.target===event.currentTarget)setForm({});}}><form role="dialog" aria-modal="true" aria-labelledby="crm-dialog-title" className="w-full max-w-md space-y-4 rounded-2xl bg-white p-6 shadow-xl" onSubmit={(e)=>{e.preventDefault();void submit(form.kind==='invite'?'invite':'change-email',form);}}><h2 id="crm-dialog-title" className="font-serif text-2xl">{form.kind==='invite'?'Invite a customer':'Change customer email'}</h2><label className="block text-sm font-semibold">Email<input type="email" className={`${cx} mt-2`} required value={form.email??''} onChange={(e)=>setForm({...form,email:e.target.value})}/></label><div className="flex justify-end gap-2"><button type="button" className="rounded-full border px-4 py-2 text-sm" onClick={()=>setForm({})}>Cancel</button><button className={btn} disabled={busy}>{form.kind==='invite'?'Send invitation':'Save email'}</button></div></form></div>}
  </main>;
}

function RecordTable({ rows, columns, onAction, actionLabel = 'Update status', resolve }: { rows: RecordRow[]; columns: string[]; onAction?: (row: RecordRow) => void; actionLabel?: string; resolve?: (id?: string | null) => string }) {
  return <div className="mt-5 overflow-x-auto"><table className="w-full min-w-[680px] text-left text-sm"><thead className="border-b border-[#183A1D]/10 text-xs text-[#677364]"><tr>{columns.map((column)=><th key={column} className="p-3 font-semibold">{column.replaceAll('_',' ')}</th>)}{onAction&&<th className="p-3">Action</th>}</tr></thead><tbody>{rows.map((row)=><tr key={row.id} className="border-b border-[#183A1D]/[.07] align-top">{columns.map((column)=><td key={column} className="max-w-64 break-words p-3 text-xs">{column.endsWith('_id')&&resolve?resolve(row[column]):typeof row[column]==='object'&&row[column]!==null?JSON.stringify(row[column]):String(row[column]??'—')}</td>)}{onAction&&<td className="p-3"><button className="text-xs font-semibold underline" onClick={()=>onAction(row)}>{actionLabel}</button></td>}</tr>)}</tbody></table></div>;
}
