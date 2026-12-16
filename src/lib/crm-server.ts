import { createClient, type User } from '@supabase/supabase-js';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export type CrmRole = 'admin' | 'staff' | 'support';
type CrmService = NonNullable<ReturnType<typeof createCrmServiceClient>>;

export type CrmAccessResult =
  | { ok: false; error: string; status: 401 | 403 | 500 | 503 }
  | { ok: true; user: User; role: CrmRole; service: CrmService };

export function createCrmServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
}

export async function getCrmAccess(): Promise<CrmAccessResult> {
  const sessionClient = await createSupabaseServerClient();
  const service = createCrmServiceClient();
  if (!sessionClient || !service) return { ok: false, error: 'CRM server configuration is incomplete.', status: 503 };

  const { data: { user }, error } = await sessionClient.auth.getUser();
  if (error || !user) return { ok: false, error: 'Sign in to continue.', status: 401 };

  const { data: staff, error: staffError } = await service.from('crm_staff').select('role').eq('user_id', user.id).maybeSingle();
  if (staffError) return { ok: false, error: 'Unable to verify CRM access.', status: 500 };

  const bootstrapEmails = (process.env.LANTERN_CRM_ADMIN_EMAILS ?? '').split(',').map((email) => email.trim().toLowerCase()).filter(Boolean);
  const role: CrmRole | null = staff?.role ?? (user.email && bootstrapEmails.includes(user.email.toLowerCase()) ? 'admin' : null);
  if (!role) return { ok: false, error: 'You do not have access to Lantern CRM.', status: 403 };
  return { ok: true, user, role, service };
}

export async function auditCrmAction(service: CrmService, actor: User, action: string, entityType: string, entityId?: string, details: Record<string, unknown> = {}) {
  const { error } = await service.from('crm_audit_log').insert({
    actor_id: actor.id,
    action,
    entity_type: entityType,
    entity_id: entityId ?? null,
    details,
  });
  if (error) {
    console.error('Could not write CRM audit record.', error.message);
    throw new Error('Could not record this CRM action.');
  }
}
