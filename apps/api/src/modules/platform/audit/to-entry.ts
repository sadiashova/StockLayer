import type { AuditLogEntry } from '@stocklayer/shared';

interface Row {
  id: string; action: string; outcome: 'SUCCESS' | 'FAILURE'; entityType: string | null; entityId: string | null;
  errorMessage: string | null; metadata: unknown; ip: string | null; requestId: string | null; createdAt: Date;
  actor?: { id: string; name: string; email: string } | null;
}

export function toAuditEntry(r: Row): AuditLogEntry {
  return {
    id: r.id, action: r.action, outcome: r.outcome, entityType: r.entityType, entityId: r.entityId,
    errorMessage: r.errorMessage, metadata: r.metadata, actor: r.actor ?? null, ip: r.ip, requestId: r.requestId,
    createdAt: r.createdAt.toISOString(),
  };
}
