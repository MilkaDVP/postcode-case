import type { PrintResult } from "../../shared/types/common.types.js";

export interface RegisterPrintAttemptRequest {
  result: PrintResult;
  errorMessage?: string | null;
  operatorId?: string | null;
}

