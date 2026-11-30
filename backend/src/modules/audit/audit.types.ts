import type { AuditEventType } from "../../shared/types/common.types.js";

export interface AuditLog {
  operatorId?: string | null;
  operatorName?: string | null;
  id: string;
  eventType: AuditEventType;
  objectType: string;
  objectId: string;
  occurredAt: string;
  source: string;
  changes: string | null;
  description: string | null;
}

