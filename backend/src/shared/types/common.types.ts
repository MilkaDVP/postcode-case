export type ProcessingType = "ACCEPTANCE" | "RETURN" | "FORWARDING";
export type EligibilityStatus = "ELIGIBLE" | "BLOCKED" | "NEEDS_REVIEW";
export type ShipmentStatus = "RECEIVED" | "FOUND" | "VERIFIED" | "ASSIGNED" | "BLOCKED" | "NEEDS_REVIEW" | "DISPATCHED";
export type ContainerStatus = "DRAFT" | "OPEN" | "READY_TO_CLOSE" | "CLOSED" | "DOCUMENTED" | "DISPATCHED";
export type DocumentStatus = "NOT_CREATED" | "GENERATED" | "PRINT_PENDING" | "PRINTED" | "PRINT_ERROR" | "SUPERSEDED";
export type DocumentType = "CONTAINER_LABEL" | "FORM_23A";
export type RoutingStatus = "RESOLVED" | "NOT_FOUND" | "AMBIGUOUS";
export type PrintResult = "SUCCESS" | "ERROR";
export type AuditEventType = "CREATED" | "UPDATED" | "STATUS_CHANGED" | "DOCUMENT_GENERATED" | "PRINT_ATTEMPTED" | "DISPATCHED";

