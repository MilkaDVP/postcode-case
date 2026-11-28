import type { EligibilityStatus } from "../../shared/types/common.types.js";

export interface EligibilityIssue {
  code: string;
  severity: "BLOCKED" | "WARNING";
  reason: string;
  recommendation: string;
}

export interface EligibilityResult {
  shipmentId: string;
  barcode: string;
  status: EligibilityStatus;
  eligible: boolean;
  issues: EligibilityIssue[];
  checkedAt: string;
}
