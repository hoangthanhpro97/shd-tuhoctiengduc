import 'server-only';
import { getAdminPool } from './db';

export type AdminAuditAction =
  | 'VIEW_LEAD_PHONE'
  | 'SYNC_LEAD_CRM'
  | 'UPDATE_SITE_SETTING'
  | 'ADMIN_LOGIN'
  | 'STAFF_LOGOUT'
  | 'CREATE_STAFF_USER'
  | 'UPDATE_STAFF_USER'
  | 'REVOKE_STAFF_SESSIONS'
  | 'PRESIGN_MEDIA_UPLOAD'
  | 'CONFIRM_MEDIA_UPLOAD'
  | 'DELETE_MEDIA_ASSET'
  | 'MARK_MEDIA_MISSING'
  | 'CREATE_CATALOG_ITEM'
  | 'UPDATE_CATALOG_ITEM'
  | 'DELETE_CATALOG_ITEM'
  | 'TAG_EXAM_TOPICS'
  | 'CREATE_EXAM_DRAFT'
  | 'UPDATE_EXAM_DRAFT'
  | 'DELETE_EXAM_DRAFT'
  | 'AI_CHECK_EXAM_DRAFT'
  | 'APPROVE_EXAM_DRAFT'
  | 'REJECT_EXAM_DRAFT'
  | 'PUBLISH_EXAM_DRAFT'
  | 'ROLLBACK_EXAM_VERSION'
  | 'UNPUBLISH_EXAM_VERSION'
  | 'CREATE_LESSON'
  | 'UPDATE_LESSON'
  | 'PUBLISH_LESSON'
  | 'ARCHIVE_LESSON'
  | 'REORDER_LESSONS'
  | 'VIEW_STUDENT_DETAIL'
  | 'UPDATE_LEARNER_GOAL'
  | 'UPDATE_LEAD_LIFECYCLE'
  | 'REVOKE_LEAD_CONSENT'
  | 'UPDATE_GUARDIAN_STATUS'
  | 'REVEAL_PHONE_RATE_LIMITED'
  | 'CREATE_GIFT_CODE'
  | 'UPDATE_GIFT_CODE'
  | 'CREATE_MARKETING_COST'
  | 'UPDATE_MARKETING_COST'
  | 'DELETE_MARKETING_COST';

export interface AdminAuditRecord {
  id: string;
  actorEmail: string;
  actorRole: string;
  action: AdminAuditAction;
  targetType: string;
  targetId: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface AuditQueryExecutor {
  query: ReturnType<typeof getAdminPool>['query'];
}

export async function recordAdminAuditLog(
  input: {
    actorEmail: string;
    actorRole: string;
    action: AdminAuditAction;
    targetType: string;
    targetId: string;
    metadata?: Record<string, unknown>;
  },
  executor: AuditQueryExecutor = getAdminPool(),
): Promise<AdminAuditRecord> {
  const res = await executor.query<{
    id: string;
    actor_email: string;
    actor_role: string;
    action: AdminAuditAction;
    target_type: string;
    target_id: string;
    metadata: Record<string, unknown>;
    created_at: Date | string;
  }>(
    `INSERT INTO admin_audit_logs (actor_email, actor_role, action, target_type, target_id, metadata)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb)
     RETURNING id, actor_email, actor_role, action, target_type, target_id, metadata, created_at`,
    [
      input.actorEmail,
      input.actorRole,
      input.action,
      input.targetType,
      input.targetId,
      JSON.stringify(input.metadata ?? {}),
    ],
  );
  const row = res.rows[0]!;
  return {
    id: row.id,
    actorEmail: row.actor_email,
    actorRole: row.actor_role,
    action: row.action,
    targetType: row.target_type,
    targetId: row.target_id,
    metadata: row.metadata ?? {},
    createdAt: new Date(row.created_at).toISOString(),
  };
}

export async function listAdminAuditLogs(limit = 30): Promise<AdminAuditRecord[]> {
  const res = await getAdminPool().query<{
    id: string;
    actor_email: string;
    actor_role: string;
    action: AdminAuditAction;
    target_type: string;
    target_id: string;
    metadata: Record<string, unknown>;
    created_at: Date | string;
  }>(
    `SELECT id, actor_email, actor_role, action, target_type, target_id, metadata, created_at
       FROM admin_audit_logs
      ORDER BY created_at DESC
      LIMIT $1`,
    [limit],
  );
  return res.rows.map((row) => ({
    id: row.id,
    actorEmail: row.actor_email,
    actorRole: row.actor_role,
    action: row.action,
    targetType: row.target_type,
    targetId: row.target_id,
    metadata: row.metadata ?? {},
    createdAt: new Date(row.created_at).toISOString(),
  }));
}
