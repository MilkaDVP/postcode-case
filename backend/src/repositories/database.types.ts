import type { AuditLog } from "../modules/audit/audit.types.js";
import type { Container, ContainerItem, ContainerModel, ContainerType } from "../modules/containers/container.types.js";
import type { Document, DocumentContainer, PrintJob } from "../modules/documents/document.types.js";
import type { DispatchRecord } from "@postcode/contracts";
import type { ShipmentOperation } from "../modules/operations/operation.types.js";
import type { RoutingPlan } from "../modules/routing/routing.types.js";
import type { Shipment } from "../modules/shipments/shipment.types.js";

export interface DatabaseSnapshot {
  shipments: Shipment[];
  operations: ShipmentOperation[];
  routingPlans: RoutingPlan[];
  containers: Container[];
  containerTypes: ContainerType[];
  containerModels: ContainerModel[];
  containerItems: ContainerItem[];
  documents: Document[];
  documentContainers: DocumentContainer[];
  printJobs: PrintJob[];
  dispatches: DispatchRecord[];
  auditLogs: AuditLog[];
}
