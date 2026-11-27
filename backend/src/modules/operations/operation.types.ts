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

