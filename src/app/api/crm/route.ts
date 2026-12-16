import { auditCrmAction as audit, getCrmAccess as access } from '@/lib/crm-server';
import { stripeErrorMessage, SUPPORTER_PRICES, stripeRequest } from '@/lib/stripe';

export const runtime = 'nodejs';
const CRM_CITY_IDS = new Set(['manchester', 'london', 'bristol', 'southampton', 'edinburgh', 'dublin', 'llangollen']);

function jsonError(error: string, status: number) {
  return Response.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } });
}

function validText(value: unknown, max = 2000) {
  return typeof value === 'string' && value.trim().length > 0 && value.trim().length <= max;
}

function appOrigin(request: Request) {
  const configured = process.env.APP_URL ?? new URL(request.url).origin;
  const url = new URL(configured);
  if (url.protocol !== 'https:' && url.hostname !== 'localhost') throw new Error('APP_URL must use HTTPS.');
  return url.origin;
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
    const { data: memberships, error: membershipError } = await service.from('supporter_memberships').select('user_id,status,current_period_end');
    if (membershipError) return jsonError('Unable to load supporter membership statuses.', 500);
    const membershipByUser = new Map((memberships ?? []).map((item) => [item.user_id, item]));
    return Response.json({ customers: data.users.map((user) => ({
      id: user.id,
      email: user.email ?? '',
      emailConfirmedAt: user.email_confirmed_at,
      createdAt: user.created_at,
      lastSignInAt: user.last_sign_in_at,
      displayName: typeof user.user_metadata?.display_name === 'string' ? user.user_metadata.display_name : '',
      pronouns: typeof user.user_metadata?.pronouns === 'string' ? user.user_metadata.pronouns : '',
      phone: typeof user.user_metadata?.phone === 'string' ? user.user_metadata.phone : '',
      membership: membershipByUser.get(user.id) ?? null,
    })) }, { headers: { 'Cache-Control': 'no-store' } });
  }

  if (view === 'billing') {
    const [membershipResult, paymentResult, productResult, usersResult] = await Promise.all([
      service.from('supporter_memberships').select('*').order('current_period_end', { ascending: false }),
      service.from('crm_payments').select('*').order('created_at', { ascending: false }).limit(250),
      service.from('crm_products').select('id,name,description,stripe_price_id,active').eq('active', true).order('name'),
      service.auth.admin.listUsers({ page: 1, perPage: 500 }),
    ]);
    if (membershipResult.error || paymentResult.error || productResult.error || usersResult.error) {
      return jsonError('Unable to load billing records. Apply the CRM billing migration and check Stripe configuration.', 500);
    }
    const users = new Map(usersResult.data.users.map((member) => [member.id, {
      email: member.email ?? '',
      displayName: typeof member.user_metadata?.display_name === 'string' ? member.user_metadata.display_name : '',
    }]));
    return Response.json({
      memberships: (membershipResult.data ?? []).map((membership) => ({
        ...membership,
        customer: users.get(membership.user_id) ?? { email: '', displayName: '' },
      })),
      payments: (paymentResult.data ?? []).map((payment) => ({
        ...payment,
        customer: users.get(payment.user_id) ?? { email: '', displayName: '' },
      })),
      products: productResult.data ?? [],
    }, { headers: { 'Cache-Control': 'no-store' } });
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

  if (action === 'subscription-create') {
    if (!validText(body.userId, 80) || !['month', 'year'].includes(String(body.interval))) return jsonError('Choose a customer and a valid Supporter interval.', 400);
    if (!process.env.STRIPE_SECRET_KEY || !process.env.STRIPE_WEBHOOK_SECRET) return jsonError('Stripe billing is not configured.', 503);
    const { data: memberResult, error: memberError } = await service.auth.admin.getUserById(String(body.userId));
    if (memberError || !memberResult.user?.email) return jsonError('Customer account not found or has no email address.', 404);
    const { data: membership, error: membershipError } = await service.from('supporter_memberships').select('status,current_period_end,stripe_customer_id').eq('user_id', String(body.userId)).maybeSingle();
    if (membershipError) return jsonError('Could not check the current membership.', 500);
    if (membership && ['active', 'trialing'].includes(membership.status) && new Date(membership.current_period_end) > new Date()) {
      return jsonError('This customer already has an active Supporter subscription.', 409);
    }

    try {
      const origin = appOrigin(request);
      const params = new URLSearchParams({
        mode: 'subscription',
        success_url: `${origin}/profile?billing=success`,
        cancel_url: `${origin}/profile?billing=cancelled`,
        client_reference_id: String(body.userId),
        'line_items[0][quantity]': '1',
        'line_items[0][price_data][currency]': 'gbp',
        'line_items[0][price_data][unit_amount]': String(SUPPORTER_PRICES[body.interval as 'month' | 'year'].amount),
        'line_items[0][price_data][product_data][name]': 'Lantern Supporter',
        'line_items[0][price_data][recurring][interval]': String(body.interval),
        'metadata[user_id]': String(body.userId),
        'metadata[created_by]': user.id,
        'subscription_data[metadata][user_id]': String(body.userId),
        'subscription_data[metadata][created_by]': user.id,
      });
      if (membership?.stripe_customer_id) params.set('customer', membership.stripe_customer_id);
      else params.set('customer_email', memberResult.user.email);
      const session = await stripeRequest<{ id: string; url?: string }>('checkout/sessions', params);
      if (!session.url) return jsonError('Stripe did not return a checkout link.', 502);
      await audit(service, user, 'subscription.checkout_created', 'subscription', session.id, { userId: body.userId, interval: body.interval });
      return Response.json({ url: session.url });
    } catch (error) {
      const message = stripeErrorMessage(error);
      console.error(`Could not create a Supporter checkout session: ${message}`);
      return jsonError(message, 502);
    }
  }

  if (action === 'subscription-update') {
    const operation = body.operation;
    if (!validText(body.userId, 80) || !['change', 'cancel', 'resume'].includes(String(operation))) return jsonError('Choose a customer and a valid subscription action.', 400);
    if (operation === 'change' && !['month', 'year'].includes(String(body.interval))) return jsonError('Choose a monthly or yearly interval.', 400);
    if (!process.env.STRIPE_SECRET_KEY) return jsonError('Stripe billing is not configured.', 503);
    const { data: membership, error: membershipError } = await service.from('supporter_memberships').select('*').eq('user_id', String(body.userId)).maybeSingle();
    if (membershipError) return jsonError('Could not load this Supporter subscription.', 500);
    if (!membership) return jsonError('No Supporter subscription was found for this customer.', 404);

    try {
      const subscription = await stripeRequest<{
        id: string;
        status: string;
        cancel_at_period_end: boolean;
        current_period_end: number;
        items?: { data?: Array<{ id: string; price?: { id?: string; product?: string | { id: string }; recurring?: { interval?: string } } }> };
      }>(`subscriptions/${encodeURIComponent(membership.stripe_subscription_id)}`, undefined, 'GET');
      const params = new URLSearchParams();
      let updatedPriceId = membership.stripe_price_id;
      if (operation === 'cancel') {
        if (subscription.status === 'canceled') return jsonError('This subscription is already canceled.', 409);
        params.set('cancel_at_period_end', 'true');
      } else if (operation === 'resume') {
        if (!subscription.cancel_at_period_end) return jsonError('This subscription is not scheduled to cancel.', 409);
        params.set('cancel_at_period_end', 'false');
      } else {
        const item = subscription.items?.data?.[0];
        const product = item?.price?.product;
        const productId = typeof product === 'string' ? product : product?.id;
        if (!item?.id || !productId) return jsonError('Stripe did not return the subscription item needed to change its interval.', 502);
        if (item.price?.recurring?.interval === body.interval) return jsonError('This subscription already uses that billing interval.', 409);
        const priceParams = new URLSearchParams({
          product: productId,
          currency: 'gbp',
          unit_amount: String(SUPPORTER_PRICES[body.interval as 'month' | 'year'].amount),
          'recurring[interval]': String(body.interval),
        });
        const price = await stripeRequest<{ id: string }>('prices', priceParams, 'POST', `crm-supporter-price-${productId}-${body.interval}`);
        updatedPriceId = price.id;
        params.set('items[0][id]', item.id);
        params.set('items[0][price]', price.id);
        params.set('proration_behavior', 'create_prorations');
      }
      const updated = await stripeRequest<{
        id: string;
        status: string;
        cancel_at_period_end: boolean;
        current_period_end: number;
      }>(`subscriptions/${encodeURIComponent(membership.stripe_subscription_id)}`, params, 'POST', operation === 'change' ? `crm-supporter-change-${membership.stripe_subscription_id}-${membership.updated_at}-${updatedPriceId}` : undefined);
      const { error } = await service.from('supporter_memberships').update({
        cancel_at_period_end: updated.cancel_at_period_end,
        current_period_end: new Date(updated.current_period_end * 1000).toISOString(),
        stripe_price_id: updatedPriceId,
        status: updated.status,
        updated_at: new Date().toISOString(),
      }).eq('user_id', String(body.userId));
      if (error) return jsonError('Stripe changed the subscription, but Lantern could not sync its status. The webhook will retry the sync.', 502);
      await audit(service, user, `subscription.${operation}`, 'subscription', updated.id, { userId: body.userId, interval: operation === 'change' ? body.interval : undefined });
      return Response.json({ ok: true });
    } catch (error) {
      console.error('Could not update the Supporter subscription.', error);
      return jsonError(error instanceof Error ? error.message : 'Could not update the Supporter subscription.', 502);
    }
  }

  if (action === 'payment-checkout') {
    if (!validText(body.userId, 80) || !['catalog', 'custom'].includes(String(body.pricingMode))) return jsonError('Choose a customer and payment type.', 400);
    if (!process.env.STRIPE_SECRET_KEY || !process.env.STRIPE_WEBHOOK_SECRET) return jsonError('Stripe billing is not configured.', 503);
    const { data: memberResult, error: memberError } = await service.auth.admin.getUserById(String(body.userId));
    if (memberError || !memberResult.user?.email) return jsonError('Customer account not found or has no email address.', 404);

    let amount = 0;
    let description = '';
    let priceId: string | null = null;
    let productId: string | null = null;
    if (body.pricingMode === 'catalog') {
      if (!validText(body.productId, 80)) return jsonError('Choose an active catalog product.', 400);
      const { data: product, error: productError } = await service.from('crm_products').select('id,name,description,stripe_price_id,active').eq('id', String(body.productId)).eq('active', true).maybeSingle();
      if (productError) return jsonError('Could not load the selected catalog product.', 500);
      if (!product?.stripe_price_id) return jsonError('The selected catalog product is unavailable or has no Stripe price.', 400);
      try {
        const price = await stripeRequest<{ id: string; active: boolean; type: string; currency: string; unit_amount: number | null }>(`prices/${encodeURIComponent(product.stripe_price_id)}`, undefined, 'GET');
        if (!price.active || price.type !== 'one_time' || price.currency !== 'gbp' || !Number.isInteger(price.unit_amount) || !price.unit_amount || price.unit_amount < 1) {
          return jsonError('Choose an active one-time Stripe price in GBP.', 400);
        }
        priceId = price.id;
        productId = product.id;
        amount = price.unit_amount;
        description = product.name;
      } catch (error) {
        console.error('Could not validate the Stripe catalog price.', error);
        return jsonError(error instanceof Error ? error.message : 'Could not validate the catalog price.', 502);
      }
    } else {
      const pounds = typeof body.amount === 'number' || typeof body.amount === 'string' ? Number(body.amount) : NaN;
      amount = Math.round(pounds * 100);
      if (!Number.isFinite(pounds) || Math.abs(pounds * 100 - amount) > 1e-8 || amount < 1 || amount > 1_000_000) return jsonError('Enter an amount between £0.01 and £10,000, with no more than two decimal places.', 400);
      if (!validText(body.description, 160)) return jsonError('Add a payment description.', 400);
      description = String(body.description).trim();
    }

    try {
      const paymentId = crypto.randomUUID();
      const origin = appOrigin(request);
      const params = new URLSearchParams({
        mode: 'payment',
        success_url: `${origin}/profile?payment=success`,
        cancel_url: `${origin}/profile?payment=cancelled`,
        client_reference_id: String(body.userId),
        'line_items[0][quantity]': '1',
        'metadata[crm_payment_id]': paymentId,
        'metadata[user_id]': String(body.userId),
        'metadata[created_by]': user.id,
        'payment_intent_data[metadata][crm_payment_id]': paymentId,
        'payment_intent_data[metadata][user_id]': String(body.userId),
      });
      if (priceId) params.set('line_items[0][price]', priceId);
      else {
        params.set('line_items[0][price_data][currency]', 'gbp');
        params.set('line_items[0][price_data][unit_amount]', String(amount));
        params.set('line_items[0][price_data][product_data][name]', description);
      }
      const { data: membership, error: membershipError } = await service.from('supporter_memberships').select('stripe_customer_id').eq('user_id', String(body.userId)).maybeSingle();
      if (membershipError) return jsonError('Could not load the customer billing profile.', 500);
      if (membership?.stripe_customer_id) params.set('customer', membership.stripe_customer_id);
      else params.set('customer_email', memberResult.user.email);
      const session = await stripeRequest<{ id: string; url?: string }>('checkout/sessions', params);
      if (!session.url) return jsonError('Stripe did not return a checkout link.', 502);
      const { error: insertError } = await service.from('crm_payments').insert({
        id: paymentId,
        user_id: String(body.userId),
        created_by: user.id,
        source: 'one_time',
        product_id: productId,
        stripe_checkout_session_id: session.id,
        stripe_price_id: priceId,
        amount_total: amount,
        currency: 'gbp',
        description,
        status: 'pending',
      });
      if (insertError) {
        console.error('Could not persist the pending CRM payment.', insertError.message);
        return jsonError('A checkout link was created, but Lantern could not save its payment record. Do not retry until the payment record has been checked.', 500);
      }
      await audit(service, user, 'payment.checkout_created', 'payment', paymentId, { userId: body.userId, amount, currency: 'gbp', source: 'one_time' });
      return Response.json({ url: session.url });
    } catch (error) {
      const message = stripeErrorMessage(error);
      console.error(`Could not create the one-time payment checkout: ${message}`);
      return jsonError(message, 502);
    }
  }

  if (action === 'payment-refund') {
    if (!validText(body.paymentId, 80)) return jsonError('Choose a payment to refund.', 400);
    if (!process.env.STRIPE_SECRET_KEY) return jsonError('Stripe billing is not configured.', 503);
    const { data: payment, error: paymentError } = await service.from('crm_payments').select('*').eq('id', String(body.paymentId)).maybeSingle();
    if (paymentError) return jsonError('Could not load this payment.', 500);
    if (!payment || !['paid', 'refund_pending', 'partially_refunded'].includes(payment.status) || !payment.stripe_payment_intent_id) return jsonError('Only paid or pending-refund payments can be refunded.', 409);
    try {
      const refund = await stripeRequest<{ id: string; status?: string }>('refunds', new URLSearchParams({ payment_intent: payment.stripe_payment_intent_id }), 'POST', `crm-payment-refund-${payment.id}`);
      const status = refund.status === 'succeeded' ? 'refunded' : 'refund_pending';
      const { error } = await service.from('crm_payments').update({ status, refunded_at: status === 'refunded' ? new Date().toISOString() : null, updated_at: new Date().toISOString() }).eq('id', payment.id);
      if (error) return jsonError('Stripe accepted the refund, but Lantern could not update the payment record. The webhook will retry the sync.', 502);
      if (status === 'refunded' && payment.plan_id && payment.user_id) {
        const { error: attendeeError } = await service.from('plan_attendees').delete()
          .match({ plan_id: payment.plan_id, user_id: payment.user_id });
        if (attendeeError) return jsonError('The refund succeeded, but Lantern could not release the event ticket. The webhook will retry the sync.', 502);
      }
      await audit(service, user, 'payment.refunded', 'payment', payment.id, { stripeRefundId: refund.id, amount: payment.amount_total, currency: payment.currency });
      return Response.json({ ok: true, status });
    } catch (error) {
      console.error('Could not refund the Stripe payment.', error);
      return jsonError(error instanceof Error ? error.message : 'Could not refund this payment.', 502);
    }
  }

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

  if (action === 'customer-profile-save') {
    if (!validText(body.userId, 80)) return jsonError('Choose a customer account.', 400);
    const displayName = typeof body.displayName === 'string' ? body.displayName.trim() : '';
    const pronouns = typeof body.pronouns === 'string' ? body.pronouns.trim() : '';
    const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    if (displayName.length > 80 || pronouns.length > 40 || phone.length > 40 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return jsonError('Enter a valid email address and keep contact details within the allowed lengths.', 400);
    }
    const { data: existing, error: existingError } = await service.auth.admin.getUserById(String(body.userId));
    if (existingError || !existing.user) return jsonError('Customer account not found.', 404);
    const emailChanged = email !== existing.user.email;
    const changedFields = [
      ...(displayName !== existing.user.user_metadata?.display_name ? ['display_name'] : []),
      ...(emailChanged ? ['email'] : []),
      ...(phone !== existing.user.user_metadata?.phone ? ['phone'] : []),
      ...(pronouns !== existing.user.user_metadata?.pronouns ? ['pronouns'] : []),
    ];
    const { error } = await service.auth.admin.updateUserById(String(body.userId), {
      ...(emailChanged ? { email, email_confirm: false } : {}),
      user_metadata: { ...existing.user.user_metadata, display_name: displayName, pronouns, phone },
    });
    if (error) return jsonError('Could not update the customer profile.', 400);
    await audit(service, user, 'customer.profile_updated', 'customer', String(body.userId), { changedFields });
    return Response.json({ ok: true, emailConfirmationRequired: emailChanged });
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
      ...(typeof body.description === 'string' ? { description: body.description.slice(0, 4000) } : {}),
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
    if (!validText(body.id, 80) || !['approved', 'rejected', 'pending'].includes(String(body.status))) return jsonError('Choose a valid moderation decision.', 400);
    const table = action === 'moderate-plan' ? 'plans' : 'safe_spaces';
    if (action === 'moderate-plan') {
      const { data: plan, error: planError } = await service.from('plans')
        .select('host_cancelled_at')
        .eq('id', String(body.id))
        .maybeSingle();
      if (planError) return jsonError('Could not verify this plan before changing its status.', 500);
      if (!plan) return jsonError('Plan not found.', 404);
      if (body.status === 'approved' && plan.host_cancelled_at) return jsonError('A plan cancelled by its host cannot be approved.', 409);
      if (body.status !== 'approved' && !plan.host_cancelled_at) {
        const { data: payments, error: paymentError } = await service.from('crm_payments')
          .select('id')
          .eq('plan_id', String(body.id))
          .in('status', ['pending', 'paid', 'refund_pending', 'partially_refunded'])
          .limit(1);
        if (paymentError) return jsonError('Could not check the plan’s ticket payments.', 500);
        if (payments?.length) return jsonError('Refund or cancel this plan’s active ticket payments before unpublishing it.', 409);
      }
    }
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

  if (action === 'venue-save') {
    if (!validText(body.name, 160) || !validText(body.neighborhood, 160) || !validText(body.category, 100) || !validText(body.cityId, 40) || !CRM_CITY_IDS.has(String(body.cityId))) {
      return jsonError('Add a venue name, city, neighbourhood and category.', 400);
    }
    const payload = {
      name: String(body.name).trim(),
      city_id: String(body.cityId).trim(),
      neighborhood: String(body.neighborhood).trim(),
      category: String(body.category).trim(),
      description: typeof body.description === 'string' ? body.description.trim().slice(0, 1200) : '',
      safety_tags: Array.isArray(body.safetyTags) ? body.safetyTags.filter((tag): tag is string => typeof tag === 'string').map((tag) => tag.trim().slice(0, 80)).filter(Boolean).slice(0, 12) : [],
      moderation_status: 'approved',
      moderation_note: null,
      moderated_by: user.id,
      moderated_at: new Date().toISOString(),
    };
    const result = typeof body.id === 'string'
      ? await service.from('safe_spaces').update(payload).eq('id', body.id).select().single()
      : await service.from('safe_spaces').insert({ ...payload, submitted_by: user.id }).select().single();
    if (result.error) return jsonError('Could not save this Safe Space venue.', 400);
    await audit(service, user, typeof body.id === 'string' ? 'venue.updated' : 'venue.created', 'venue', result.data.id, { moderation_status: 'approved' });
    return Response.json({ venue: result.data });
  }

  if (action === 'venue-delete') {
    if (!validText(body.id, 80)) return jsonError('Choose a venue.', 400);
    const { error } = await service.from('safe_spaces').delete().eq('id', body.id);
    if (error) return jsonError('Could not delete the venue.', 400);
    await audit(service, user, 'venue.deleted', 'venue', String(body.id));
    return Response.json({ ok: true });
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
