import type { Operator } from "../auth/operatorStore.js";
import type { AuditLog } from "./audit.types.js";

export function attributeAudit(logs: AuditLog[], start: number, operator: Operator): void {
  for (const log of logs.slice(start)) {
    log.operatorId = operator.id;
    log.operatorName = operator.name;
  }
}
