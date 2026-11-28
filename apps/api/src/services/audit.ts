import crypto from 'node:crypto';
import type { DbClient } from '../db/client.js';

export interface AuditInput {
  actorUserId?: string | null;
  actorRole?: string | null;
  insurerId?: string | null;
  action: string;
  targetType: string;
  targetId: string;
  correlationId?: string;
  reason?: string | null;
  diff?: Record<string, unknown> | null;
  sourceIp?: string | null;
}

export async function recordAuditEvent(client: DbClient, input: AuditInput): Promise<void> {
  await client.query(
    `INSERT INTO audit_events (
      actor_user_id, actor_role, insurer_id, action, target_type, target_id,
      correlation_id, reason, diff_json, source_ip
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
    [
      input.actorUserId ?? null,
      input.actorRole ?? null,
      input.insurerId ?? null,
      input.action,
      input.targetType,
      input.targetId,
      input.correlationId ?? crypto.randomUUID(),
      input.reason ?? null,
      input.diff ? JSON.stringify(input.diff) : null,
      input.sourceIp ?? null,
    ]
  );
}
