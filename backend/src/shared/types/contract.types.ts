import type { Shipment, UpdateShipmentInput } from "../../modules/shipments/shipment.types.js";
import type { ShipmentOperation } from "../../modules/operations/operation.types.js";
import type { ResolveRoutingRequest, RoutingResolution } from "../../modules/routing/routing.types.js";
import type { ContainerDetails, DocumentDetails } from "@postcode/contracts";
import type { ApiSuccess } from "./api.types.js";

export type GetShipmentResponse = ApiSuccess<Shipment>;
export type GetShipmentOperationsResponse = ApiSuccess<ShipmentOperation[]>;
export type PatchShipmentRequest = UpdateShipmentInput;
export type PatchShipmentResponse = ApiSuccess<Shipment>;
export type EligibilityCheckResponse = ApiSuccess<import("../../modules/shipments/eligibility.types.js").EligibilityResult>;
export type ResolveRoutingResponse = ApiSuccess<RoutingResolution>;
export type ResolveRoutingRequestContract = ResolveRoutingRequest;
export type GetContainerResponse = ApiSuccess<ContainerDetails>;
export type GetContainersResponse = ApiSuccess<ContainerDetails[]>;
export type GetDocumentResponse = ApiSuccess<DocumentDetails>;
export type GetDocumentsResponse = ApiSuccess<DocumentDetails[]>;

