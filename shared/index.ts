export type ProcessingType = "ACCEPTANCE" | "RETURN" | "FORWARDING";
export type EligibilityStatus = "ELIGIBLE" | "BLOCKED" | "NEEDS_REVIEW";
export type ShipmentStatus = "RECEIVED" | "FOUND" | "VERIFIED" | "ASSIGNED" | "BLOCKED" | "NEEDS_REVIEW" | "DISPATCHED";
export type ContainerStatus = "DRAFT" | "OPEN" | "READY_TO_CLOSE" | "CLOSED" | "DOCUMENTED" | "DISPATCHED";
export type DocumentStatus = "NOT_CREATED" | "GENERATED" | "PRINT_PENDING" | "PRINTED" | "PRINT_ERROR" | "SUPERSEDED";
export type DocumentType = "CONTAINER_LABEL" | "FORM_23A";
export type RoutingStatus = "RESOLVED" | "NOT_FOUND" | "AMBIGUOUS";
export type PrintResult = "SUCCESS" | "ERROR";
export type AuditEventType =
  | "CREATED"
  | "UPDATED"
  | "STATUS_CHANGED"
  | "SEARCHED"
  | "ELIGIBILITY_CHECKED"
  | "DOCUMENT_GENERATED"
  | "PRINT_ATTEMPTED"
  | "DISPATCHED";

export interface Shipment {
  id: string;
  barcode: string;
  originOffice: string;
  sourceSystem: string;
  processingType: ProcessingType;
  mailType: string;
  mailGroup: string | null;
  classification: string;
  category: string;
  rank: string | null;
  dispatchMethod: string;
  weightGrams: number;
  actualGrossWeightGrams: number | null;
  submitterGrossWeightGrams: number | null;
  destinationIndex: string | null;
  destinationCountryCode: string | null;
  returnReason: string | null;
  storageExpiryDate: string | null;
  eligibilityStatus: EligibilityStatus;
  status: ShipmentStatus;
  containerDirectionId: string | null;
  invoiceDirectionId: string | null;
  activeContainerId: string | null;
  createdAt: string;
  updatedAt: string;
}

export type UpdateShipmentInput = Partial<Pick<Shipment,
  | "weightGrams"
  | "destinationIndex"
  | "destinationCountryCode"
  | "mailType"
  | "classification"
  | "category"
  | "rank"
  | "dispatchMethod"
  | "processingType"
  | "storageExpiryDate"
  | "returnReason"
>>;

export interface ShipmentOperation {
  id: string;
  shipmentId: string;
  operationCode: string;
  operationName: string;
  operationDate: string;
  reason: string | null;
  source: string;
  createdAt: string;
}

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

export interface RoutingPlan {
  id: string;
  originOffice: string;
  classification: string;
  mailType: string;
  category: string;
  rank: string | null;
  dispatchMethod: string;
  destinationCountryCode: string | null;
  destinationIndexFrom: string | null;
  destinationIndexTo: string | null;
  containerDirectionId: string;
  invoiceDirectionId: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ResolveRoutingRequest {
  shipmentId: string;
  originOffice?: string;
}

export interface RoutingResolution {
  status: RoutingStatus;
  ruleId?: string;
  containerDirectionId?: string;
  invoiceDirectionId?: string;
  matchedRuleIds: string[];
  message?: string;
}

export interface Container {
  id: string;
  barcode: string | null;
  originOffice: string;
  directionId: string;
  containerTypeId: string;
  containerModelId: string;
  status: ContainerStatus;
  tareWeightGrams: number;
  contentsWeightGrams: number;
  grossWeightGrams: number;
  containerNumber: string | null;
  sealNumber: string | null;
  createdAt: string;
  closedAt: string | null;
  updatedAt: string;
}

export interface ContainerItem {
  id: string;
  containerId: string;
  shipmentId: string | null;
  childContainerId: string | null;
  addedAt: string;
  removedAt: string | null;
  operatorId: string | null;
  source: string;
}

export interface ContainerType {
  id: string;
  name: string;
  compatibleMailGroups: string[];
  compatibleMailTypes: string[];
  createdAt: string;
  updatedAt: string;
}

export interface ContainerModel {
  id: string;
  containerTypeId: string;
  name: string;
  tareWeightGrams: number;
  maxWeightGrams: number;
  createdAt: string;
  updatedAt: string;
}

export interface ContainerCatalog {
  types: ContainerType[];
  models: ContainerModel[];
}

export interface UpdateContainerRequest {
  containerTypeId?: string;
  containerModelId?: string;
  containerNumber?: string | null;
  sealNumber?: string | null;
}

export interface ContainerDetails extends Container {
  items: Array<ContainerItem & {
    shipment: Shipment | null;
    childContainer: Container | null;
  }>;
  itemCount: number;
  containerType: ContainerType | null;
  containerModel: ContainerModel | null;
  category: string | null;
  attachmentType: string | null;
  markings: string[];
  classificationDiagnostic: string | null;
  classificationBlocksClosing: boolean;
}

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

export interface DocumentDetails extends Document {
  dispatched: boolean;
  pendingLabels: { containerId: string; barcode: string; documentId: string | null }[];
  containerIds: string[];
}

export interface DispatchRecord {
  id: string;
  documentId: string;
  batchId: string;
  operatorId: string | null;
  dispatchedAt: string;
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

export interface RegisterPrintAttemptRequest {
  result: PrintResult;
  errorMessage?: string | null;
  operatorId?: string | null;
}

export interface ApiSuccess<T> {
  success: true;
  data: T;
}

export interface ApiFailure {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}
