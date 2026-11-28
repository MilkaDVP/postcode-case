export type ProcessingType = 'ACCEPTANCE' | 'RETURN' | 'FORWARDING'
export type EligibilityStatus = 'ELIGIBLE' | 'BLOCKED' | 'NEEDS_REVIEW'
export type ShipmentStatus =
  | 'RECEIVED'
  | 'FOUND'
  | 'VERIFIED'
  | 'ASSIGNED'
  | 'BLOCKED'
  | 'NEEDS_REVIEW'
  | 'DISPATCHED'

export interface Shipment {
  id: string
  barcode: string
  originOffice: string
  sourceSystem: string
  processingType: ProcessingType
  mailType: string
  mailGroup: string | null
  classification: string
  category: string
  rank: string | null
  dispatchMethod: string
  weightGrams: number
  destinationIndex: string | null
  destinationCountryCode: string | null
  returnReason: string | null
  storageExpiryDate: string | null
  eligibilityStatus: EligibilityStatus
  status: ShipmentStatus
  containerDirectionId: string | null
  invoiceDirectionId: string | null
  activeContainerId: string | null
  createdAt: string
  updatedAt: string
}

export interface ShipmentOperation {
  id: string
  shipmentId: string
  operationCode: string
  operationName: string
  operationDate: string
  reason: string | null
  source: string
  createdAt: string
}

export interface EligibilityIssue {
  code: string
  severity: 'BLOCKED' | 'WARNING'
  reason: string
  recommendation: string
}

export interface EligibilityResult {
  shipmentId: string
  barcode: string
  status: EligibilityStatus
  eligible: boolean
  issues: EligibilityIssue[]
  checkedAt: string
}

export type UpdateShipmentInput = Partial<Pick<Shipment,
  | 'weightGrams'
  | 'destinationIndex'
  | 'destinationCountryCode'
  | 'mailType'
  | 'classification'
  | 'category'
  | 'rank'
  | 'dispatchMethod'
  | 'processingType'
  | 'storageExpiryDate'
  | 'returnReason'
>>
