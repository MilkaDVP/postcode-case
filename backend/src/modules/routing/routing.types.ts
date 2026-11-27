import type { RoutingStatus } from "../../shared/types/common.types.js";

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
  originOffice: string;
}

export interface RoutingResolution {
  status: RoutingStatus;
  ruleId?: string;
  containerDirectionId?: string;
  invoiceDirectionId?: string;
  matchedRuleIds: string[];
  message?: string;
}

