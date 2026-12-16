import { createClient, type User } from '@supabase/supabase-js';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export const runtime = 'nodejs';

type CrmRole = 'admin' | 'staff' | 'support';
type CrmAccessResult =
  | { ok: false; error: string; status: 401 | 403 | 503 }
  | { ok: true; user: User; role: CrmRole; service: NonNullable<ReturnType<typeof serviceClient>> };

function serviceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
}

async function access(): Promise<CrmAccessResult> {
  const sessionClient = await createSupabaseServerClient();
  const service = serviceClient();
  if (!sessionClient || !service) return { ok: false, error: 'CRM server configuration is incomplete.', status: 503 };
  const { data: { user }, error } = await sessionClient.auth.getUser();
  if (error || !user) return { ok: false, error: 'Sign in to continue.', status: 401 };
  const { data: staff } = await service.from('crm_staff').select('role').eq('user_id', user.id).maybeSingle();
  const bootstrapEmails = (process.env.LANTERN_CRM_ADMIN_EMAILS ?? '').split(',').map((email) => email.trim().toLowerCase()).filter(Boolean);
  const role: CrmRole | null = staff?.role ?? (user.email && bootstrapEmails.includes(user.email.toLowerCase()) ? 'admin' : null);
  if (!role) return { ok: false, error: 'You do not have access to Lantern CRM.', status: 403 };
  return { ok: true, user, role, service };
}

function jsonError(error: string, status: number) {
  return Response.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } });
}

function validText(value: unknown, max = 2000) {
  return typeof value === 'string' && value.trim().length > 0 && value.trim().length <= max;
}

async function audit(service: NonNullable<ReturnType<typeof serviceClient>>, actor: User, action: string, entityType: string, entityId?: string, details: Record<string, unknown> = {}) {
  await service.from('crm_audit_log').insert({ actor_id: actor.id, action, entity_type: entityType, entity_id: entityId ?? null, details });
}

export async function GET(request: Request) {
  const auth = await access();
  if (!auth.ok) return jsonError(auth.error, auth.status);
  const { role, service } = auth;
  const view = new URL(request.url).searchParams.get('view') ?? 'overview';

  if (view === 'customers') {
    if (role !== 'admin' && role !== 'staff' && role !== 'support') return jsonError('Not allowed.', 403);
    const { data, error } = await service.auth.admin.listUsers({ page: 1, perPage: 500 });
    if (error) return jsonError('Unable to load customer accounts.', 500);
    const { data: memberships } = await service.from('supporter_memberships').select('user_id,status,current_period_end');
    const membershipByUser = new Map((memberships ?? []).map((item) => [item.user_id, item]));
    return Response.json({ customers: data.users.map((user) => ({
      id: user.id,
      email: user.email ?? '',
      emailConfirmedAt: user.email_confirmed_at,
      createdAt: user.created_at,
      lastSignInAt: user.last_sign_in_at,
      displayName: typeof user.user_metadata?.display_name === 'string' ? user.user_metadata.display_name : '',
      pronouns: typeof user.user_metadata?.pronouns === 'string' ? user.user_metadata.pronouns : '',
      membership: membershipByUser.get(user.id) ?? null,
    })) }, { headers: { 'Cache-Control': 'no-store' } });
  }

  const tables: Record<string, string> = {
    tasks: 'crm_tasks', contacts: 'crm_contacts', tickets: 'crm_tickets',
    communications: 'crm_communications', products: 'crm_products',
    staff: 'crm_staff', audit: 'crm_audit_log', plans: 'plans',
    venues: 'safe_spaces', chat: 'messages',
  };
  const table = tables[view];
  if (!table) return jsonError('Unknown CRM section.', 404);
  let query = service.from(table).select('*').order('created_at', { ascending: false }).limit(250);
  if (view === 'plans') query = query.in('moderation_status', ['pending', 'approved', 'rejected']);
  if (view === 'venues') query = query.in('moderation_status', ['pending', 'approved', 'rejected']);
  if (view === 'chat') query = query.eq('room_type', 'team').order('created_at', { ascending: true });
  const { data, error } = await query;
  if (error) return jsonError(`Unable to load ${view}.`, 500);
  return Response.json({ [view]: data ?? [] }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request: Request) {
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) return jsonError('Cross-site request rejected.', 403);
  const auth = await access();
  if (!auth.ok) return jsonError(auth.error, auth.status);
  const { role, user, service } = auth;
  let body: Record<string, unknown>;
  try { body = await request.json() as Record<string, unknown>; } catch { return jsonError('Invalid request body.', 400); }
  const action = body.action;
  const adminOnly = ['invite', 'change-email', 'delete-customer', 'staff-role', 'product-save', 'product-delete', 'customer-export'];
  if (adminOnly.includes(String(action)) && role !== 'admin') return jsonError('Administrator access is required.', 403);

  if (action === 'invite') {
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return jsonError('Enter a valid email address.', 400);
    const { data, error } = await service.auth.admin.inviteUserByEmail(email, { redirectTo: `${process.env.APP_URL ?? new URL(request.url).origin}/auth/confirm?next=/community` });
    if (error) return jsonError('Could not send the invitation. Check the Supabase email template and URL settings.', 400);
    await audit(service, user, 'customer.invited', 'customer', data.user?.id, { email });
    return Response.json({ ok: true, id: data.user?.id });
  }

  if (action === 'change-email') {
    if (typeof body.userId !== 'string' || !validText(body.email, 254)) return jsonError('Provide a user and a valid email.', 400);
    const email = String(body.email).trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return jsonError('Enter a valid email address.', 400);
    const { error } = await service.auth.admin.updateUserById(body.userId, { email, email_confirm: false });
    if (error) return jsonError('Could not update the email address.', 400);
    await audit(service, user, 'customer.email_changed', 'customer', body.userId, { email });
    return Response.json({ ok: true });
  }

  if (action === 'delete-customer') {
    if (typeof body.userId !== 'string' || body.userId === user.id) return jsonError('Choose a different customer account.', 400);
    await audit(service, user, 'customer.deleted', 'customer', body.userId);
    const { error } = await service.auth.admin.deleteUser(body.userId);
    if (error) return jsonError('Could not delete the customer account.', 400);
    return Response.json({ ok: true });
  }

  if (action === 'customer-export') {
    if (!Array.isArray(body.userIds) || body.userIds.length > 100 || body.userIds.some((id) => typeof id !== 'string')) return jsonError('Select up to 100 customer accounts.', 400);
    const userIds = body.userIds as string[];
    const records = [];
    for (const id of userIds) {
      const { data: authData } = await service.auth.admin.getUserById(id);
      const { data: tasks } = await service.from('crm_tasks').select('*').eq('customer_id', id);
      const { data: communications } = await service.from('crm_communications').select('*').eq('customer_id', id);
      if (authData.user) records.push({ user: authData.user, tasks: tasks ?? [], communications: communications ?? [] });
    }
    await audit(service, user, 'customer.exported', 'customer', undefined, { count: records.length });
    return Response.json({ records }, { headers: { 'Cache-Control': 'no-store' } });
  }

  if (action === 'staff-role') {
    if (!validText(body.userId, 80) || !['admin', 'staff', 'support', 'remove'].includes(String(body.role))) return jsonError('Choose a valid staff role.', 400);
    if (body.userId === user.id && body.role !== 'admin') return jsonError('You cannot remove your own administrator access.', 400);
    if (body.role === 'remove') await service.from('crm_staff').delete().eq('user_id', body.userId);
    else {
      const { error } = await service.from('crm_staff').upsert({ user_id: body.userId, role: body.role, created_by: user.id });
      if (error) return jsonError('Could not update staff access.', 400);
    }
    await audit(service, user, 'staff.role_changed', 'staff', String(body.userId), { role: body.role });
    return Response.json({ ok: true });
  }

  if (action === 'task-save') {
    if (!validText(body.title, 180)) return jsonError('Add a task title.', 400);
    const payload = {
      title: String(body.title).trim(), description: typeof body.description === 'string' ? body.description.slice(0, 2000) : '',
      customer_id: typeof body.customerId === 'string' && body.customerId ? body.customerId : null,
      assigned_to: typeof body.assignedTo === 'string' && body.assignedTo ? body.assignedTo : null,
      status: ['open', 'in_progress', 'completed', 'cancelled'].includes(String(body.status)) ? body.status : 'open',
      priority: ['low', 'normal', 'high', 'urgent'].includes(String(body.priority)) ? body.priority : 'normal',
      due_at: typeof body.dueAt === 'string' && body.dueAt ? body.dueAt : null,
      created_by: user.id,
    };
    const result = typeof body.id === 'string'
      ? await service.from('crm_tasks').update({ ...payload, updated_at: new Date().toISOString() }).eq('id', body.id).select().single()
      : await service.from('crm_tasks').insert(payload).select().single();
    if (result.error) return jsonError('Could not save the task.', 400);
    await audit(service, user, 'task.saved', 'task', result.data.id);
    return Response.json({ task: result.data });
  }

  if (action === 'contact-save') {
    if (!validText(body.email, 254)) return jsonError('Add a contact email.', 400);
    const email = String(body.email).trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return jsonError('Enter a valid contact email.', 400);
    const { data, error } = await service.from('crm_contacts').upsert({ email, name: typeof body.name === 'string' ? body.name.slice(0, 160) : '', source: typeof body.source === 'string' ? body.source.slice(0, 80) : 'support', notes: typeof body.notes === 'string' ? body.notes.slice(0, 2000) : '' }, { onConflict: 'email' }).select().single();
    if (error) return jsonError('Could not save the contact.', 400);
    await audit(service, user, 'contact.saved', 'contact', data.id);
    return Response.json({ contact: data });
  }

  if (action === 'ticket-save') {
    if (!validText(body.subject, 240)) return jsonError('Add a ticket subject.', 400);
    const payload = {
      subject: String(body.subject).trim(), status: ['open', 'in_progress', 'waiting', 'resolved', 'closed'].includes(String(body.status)) ? body.status : 'open',
      priority: ['low', 'normal', 'high', 'urgent'].includes(String(body.priority)) ? body.priority : 'normal',
      assigned_to: typeof body.assignedTo === 'string' && body.assignedTo ? body.assignedTo : null,
      customer_id: typeof body.customerId === 'string' && body.customerId ? body.customerId : null,
      contact_id: typeof body.contactId === 'string' && body.contactId ? body.contactId : null,
      attachment_urls: Array.isArray(body.attachmentUrls) ? body.attachmentUrls.filter((url): url is string => typeof url === 'string' && /^https:\/\//i.test(url)).slice(0, 10) : [],
    };
    const result = typeof body.id === 'string'
      ? await service.from('crm_tickets').update({ ...payload, updated_at: new Date().toISOString(), ...(body.escalate ? { escalated_at: new Date().toISOString() } : {}) }).eq('id', body.id).select().single()
      : await service.from('crm_tickets').insert(payload).select().single();
    if (result.error) return jsonError('Could not save the support ticket.', 400);
    if (typeof body.message === 'string' && body.message.trim()) {
      await service.from('crm_communications').insert({ customer_id: payload.customer_id, contact_id: payload.contact_id, ticket_id: result.data.id, staff_id: user.id, channel: 'ticket', direction: 'internal', subject: payload.subject, body: body.message.trim().slice(0, 4000) });
    }
    await audit(service, user, 'ticket.saved', 'ticket', result.data.id);
    return Response.json({ ticket: result.data });
  }

  if (action === 'communication-save') {
    if (!validText(body.body, 4000)) return jsonError('Add a message or note.', 400);
    const channel = ['note', 'email', 'phone', 'ticket'].includes(String(body.channel)) ? body.channel : 'note';
    const direction = ['inbound', 'outbound', 'internal'].includes(String(body.direction)) ? body.direction : 'internal';
    const { data, error } = await service.from('crm_communications').insert({ customer_id: typeof body.customerId === 'string' ? body.customerId : null, contact_id: typeof body.contactId === 'string' ? body.contactId : null, staff_id: user.id, channel, direction, subject: typeof body.subject === 'string' ? body.subject.slice(0, 240) : '', body: String(body.body).trim().slice(0, 4000) }).select().single();
    if (error) return jsonError('Could not save the communication history entry.', 400);
    await audit(service, user, 'communication.saved', 'communication', data.id);
    return Response.json({ communication: data });
  }

  if (action === 'product-save') {
    if (!validText(body.name, 160)) return jsonError('Add a product name.', 400);
    const payload = { name: String(body.name).trim(), description: typeof body.description === 'string' ? body.description.slice(0, 1000) : '', stripe_price_id: typeof body.priceId === 'string' ? body.priceId.slice(0, 160) : null, active: body.active !== false };
    const result = typeof body.id === 'string' ? await service.from('crm_products').update({ ...payload, updated_at: new Date().toISOString() }).eq('id', body.id).select().single() : await service.from('crm_products').insert(payload).select().single();
    if (result.error) return jsonError('Could not save the product.', 400);
    await audit(service, user, 'product.saved', 'product', result.data.id);
    return Response.json({ product: result.data });
  }

  if (action === 'product-delete') {
    if (!validText(body.id, 80)) return jsonError('Choose a product.', 400);
    const { error } = await service.from('crm_products').delete().eq('id', body.id);
    if (error) return jsonError('Could not delete the product.', 400);
    await audit(service, user, 'product.deleted', 'product', String(body.id));
    return Response.json({ ok: true });
  }

  if (action === 'moderate-plan' || action === 'moderate-venue') {
    if (role !== 'admin') return jsonError('Administrator access is required to moderate submissions.', 403);
    if (!validText(body.id, 80) || !['approved', 'rejected', 'pending'].includes(String(body.status))) return jsonError('Choose a valid moderation decision.', 400);
    const table = action === 'moderate-plan' ? 'plans' : 'safe_spaces';
    const { data, error } = await service.from(table).update({ moderation_status: body.status, moderation_note: typeof body.note === 'string' ? body.note.slice(0, 1000) : null, moderated_by: user.id, moderated_at: new Date().toISOString() }).eq('id', body.id).select().single();
    if (error) return jsonError('Could not update moderation status.', 400);
    await audit(service, user, `${table}.moderated`, table === 'plans' ? 'plan' : 'venue', String(body.id), { status: body.status });
    return Response.json({ record: data });
  }

  if (action === 'venue-submit') {
    if (!validText(body.name, 160) || !validText(body.neighborhood, 160) || !validText(body.category, 100) || !validText(body.cityId, 40)) return jsonError('Add a venue name, city, neighbourhood and category.', 400);
    const { data, error } = await service.from('safe_spaces').insert({ name: String(body.name).trim(), city_id: String(body.cityId), neighborhood: String(body.neighborhood).trim(), category: String(body.category).trim(), description: typeof body.description === 'string' ? body.description.slice(0, 1200) : '', safety_tags: Array.isArray(body.safetyTags) ? body.safetyTags.filter((tag): tag is string => typeof tag === 'string').slice(0, 12) : [], submitted_by: user.id, moderation_status: 'pending' }).select().single();
    if (error) return jsonError('Could not submit this venue suggestion.', 400);
    return Response.json({ venue: data });
  }

  if (action === 'team-chat') {
    if (!validText(body.content, 2000)) return jsonError('Write a short message.', 400);
    const displayName = typeof user.user_metadata?.display_name === 'string' ? user.user_metadata.display_name.slice(0, 80) : user.email?.split('@')[0] ?? 'Staff';
    const { data, error } = await service.from('messages').insert({ room_type: 'team', room_id: 'lantern-crm', sender_name: displayName, sender_id: user.id, content: String(body.content).trim() }).select().single();
    if (error) return jsonError('Could not send the team message.', 400);
    return Response.json({ message: data });
  }

  if (action === 'signature-save') {
    const signature = typeof body.signature === 'string' ? body.signature.slice(0, 1200) : '';
    const { error } = await service.from('crm_email_signatures').upsert({ user_id: user.id, signature, updated_at: new Date().toISOString() });
    if (error) return jsonError('Could not save your email signature.', 400);
    return Response.json({ ok: true });
  }

  return jsonError('Unknown CRM action.', 404);
}
