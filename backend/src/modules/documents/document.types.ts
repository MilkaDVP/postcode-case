import type { DocumentStatus, DocumentType, PrintResult } from "../../shared/types/common.types.js";

export interface Document {
  id: string;
  documentType: DocumentType;
  documentNumber: string | null;
  version: number;
  status: DocumentStatus;
  containerId: string | null;
  batchId: string | null;
  generatedAt: string;
  content: string | null;
  createdAt: string;
}

export interface DocumentContainer {
  documentId: string;
  containerId: string;
}

export interface PrintJob {
  id: string;
  documentId: string;
  attemptNumber: number;
  attemptedAt: string;
  result: PrintResult;
  errorMessage: string | null;
  operatorId: string | null;
  createdAt: string;
}

