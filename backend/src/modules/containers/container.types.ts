import type { ContainerStatus } from "../../shared/types/common.types.js";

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

