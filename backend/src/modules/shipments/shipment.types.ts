import type { EligibilityStatus, ProcessingType, ShipmentStatus } from "../../shared/types/common.types.js";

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
  "weightGrams" | "destinationIndex" | "destinationCountryCode" | "mailType" |
  "classification" | "category" | "rank" | "dispatchMethod" | "processingType" | "storageExpiryDate" | "returnReason"
>>;

