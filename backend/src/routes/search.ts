import { randomUUID } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { getContainerDetails, getContainerDocuments } from "../modules/containers/queryContainers.js";
import { refreshDocuments } from "../modules/documents/manageDocuments.js";
import { repository } from "../repositories/repository.js";
import { AppError } from "../shared/errors/AppError.js";
import type { DatabaseSnapshot } from "../repositories/database.types.js";

export const searchRouter = Router();

const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}, "Укажите корректную дату в формате ГГГГ-ММ-ДД");

const searchSchema = z.object({
  barcode: z.string().trim().min(1).optional(),
  containerId: z.string().trim().min(1).optional(),
  documentNumber: z.string().trim().min(1).optional(),
  dateFrom: dateOnly.optional(),
  dateTo: dateOnly.optional(),
  directionId: z.string().trim().min(1).optional(),
  status: z.enum([
    "RECEIVED", "FOUND", "VERIFIED", "ASSIGNED", "BLOCKED", "NEEDS_REVIEW", "DISPATCHED",
    "DRAFT", "OPEN", "READY_TO_CLOSE", "CLOSED", "DOCUMENTED",
    "NOT_CREATED", "GENERATED", "PRINT_PENDING", "PRINTED", "PRINT_ERROR", "SUPERSEDED",
  ]).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
}).strict().refine((value) => Object.keys(value).some((key) => key !== "limit"), {
  message: "Укажите хотя бы один параметр поиска",
}).refine((value) => !value.dateFrom || !value.dateTo || value.dateFrom <= value.dateTo, {
  message: "Дата начала не может быть позже даты окончания",
});

function inRange(value: string | null, from?: string, to?: string): boolean {
  if (!from && !to) return true;
  if (!value) return false;
  const date = value.slice(0, 10);
  return (!from || date >= from) && (!to || date <= to);
}

function shipmentContainerIds(data: DatabaseSnapshot, shipmentId: string): string[] {
  return data.containerItems
    .filter((item) => item.shipmentId === shipmentId)
    .map((item) => item.containerId);
}

function documentContainerIds(data: DatabaseSnapshot, documentId: string): string[] {
  const document = data.documents.find((item) => item.id === documentId);
  if (document?.documentType === "CONTAINER_LABEL" && document.containerId) return [document.containerId];
  return data.documentContainers
    .filter((item) => item.documentId === documentId)
    .map((item) => item.containerId);
}

function documentMatchesShipment(data: DatabaseSnapshot, documentId: string, shipmentId: string): boolean {
  const shipmentContainers = new Set(shipmentContainerIds(data, shipmentId));
  return documentContainerIds(data, documentId).some((containerId) => shipmentContainers.has(containerId));
}

function eventMatches(data: DatabaseSnapshot, objectIds: string[]) {
  const ids = new Set(objectIds);
  return data.auditLogs
    .filter((event) => ids.has(event.objectId))
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
}

function page<T>(items: T[], total: number) {
  return { items, total, truncated: total > items.length };
}

function matchingShipments(data: DatabaseSnapshot, filters: z.infer<typeof searchSchema>) {
  return data.shipments.filter((shipment) => {
    const containerIds = shipmentContainerIds(data, shipment.id);
    if (filters.barcode && shipment.barcode !== filters.barcode) return false;
    if (filters.containerId && !containerIds.some((id) =>
      id === filters.containerId || data.containers.find((container) => container.id === id)?.barcode === filters.containerId)) return false;
    if (filters.documentNumber && !data.documents.some((document) =>
      document.documentNumber === filters.documentNumber && documentMatchesShipment(data, document.id, shipment.id))) return false;
    if (filters.directionId && shipment.containerDirectionId !== filters.directionId
      && shipment.invoiceDirectionId !== filters.directionId) return false;
    if (filters.status && shipment.status !== filters.status) return false;
    return inRange(shipment.updatedAt || shipment.createdAt, filters.dateFrom, filters.dateTo);
  });
}

function matchingContainers(data: DatabaseSnapshot, filters: z.infer<typeof searchSchema>) {
  return data.containers.filter((container) => {
    const items = data.containerItems.filter((item) =>
      item.containerId === container.id && item.removedAt === null);
    if (filters.barcode && !items.some((item) =>
      data.shipments.find((shipment) => shipment.id === item.shipmentId)?.barcode === filters.barcode)) return false;
    if (filters.containerId && container.id !== filters.containerId && container.barcode !== filters.containerId) return false;
    const documents = getContainerDocuments(data, container.id);
    if (filters.documentNumber && !documents.some((document) => document.documentNumber === filters.documentNumber)) return false;
    if (filters.directionId && container.directionId !== filters.directionId
      && !items.some((item) => data.shipments.find((shipment) => shipment.id === item.shipmentId)?.invoiceDirectionId === filters.directionId)) return false;
    if (filters.status && container.status !== filters.status) return false;
    return inRange(container.closedAt ?? container.createdAt, filters.dateFrom, filters.dateTo);
  });
}

function matchingDocuments(data: DatabaseSnapshot, filters: z.infer<typeof searchSchema>) {
  return data.documents.filter((document) => {
    const containerIds = documentContainerIds(data, document.id);
    const shipments = data.shipments.filter((shipment) =>
      containerIds.some((id) => shipmentContainerIds(data, shipment.id).includes(id)));
    if (filters.barcode && !shipments.some((shipment) => shipment.barcode === filters.barcode)) return false;
    if (filters.containerId && !containerIds.some((id) =>
      id === filters.containerId || data.containers.find((container) => container.id === id)?.barcode === filters.containerId)) return false;
    if (filters.documentNumber && document.documentNumber !== filters.documentNumber) return false;
    if (filters.directionId && !containerIds.some((id) => {
      const container = data.containers.find((item) => item.id === id);
      return container?.directionId === filters.directionId
        || data.containerItems.some((item) => item.containerId === id
          && shipments.find((shipment) => shipment.id === item.shipmentId)?.invoiceDirectionId === filters.directionId);
    })) return false;
    if (filters.status && document.status !== filters.status) return false;
    return inRange(document.generatedAt, filters.dateFrom, filters.dateTo);
  });
}

searchRouter.get("/", (req, res) => {
  const parsed = searchSchema.safeParse(req.query);
  if (!parsed.success) {
    throw new AppError("VALIDATION_ERROR", "Некорректные параметры поиска", 422, parsed.error.issues);
  }
  const data = repository.read();
  if (refreshDocuments(data)) repository.writeDocuments(data);
  const filters = parsed.data;
  const shipments = matchingShipments(data, filters);
  const containers = matchingContainers(data, filters);
  const documents = matchingDocuments(data, filters);

  const shipmentResults = shipments.slice(0, filters.limit).map((shipment) => {
    const containerIds = shipmentContainerIds(data, shipment.id);
    const relatedDocuments = data.documents.filter((document) =>
      documentMatchesShipment(data, document.id, shipment.id));
    const objectIds = [shipment.id, ...containerIds, ...relatedDocuments.map((document) => document.id)];
    return {
      ...shipment,
      operations: data.operations.filter((operation) => operation.shipmentId === shipment.id),
      containers: containerIds.map((id) => getContainerDetails(data, id)).filter((item) => item !== undefined),
      documents: relatedDocuments,
      printAttempts: data.printJobs.filter((job) => relatedDocuments.some((document) => document.id === job.documentId)),
      events: eventMatches(data, objectIds),
    };
  });
  const containerResults = containers.slice(0, filters.limit).map((container) => {
    const details = getContainerDetails(data, container.id);
    const relatedDocuments = getContainerDocuments(data, container.id);
    return {
      ...details,
      documents: relatedDocuments,
      printAttempts: data.printJobs.filter((job) =>
        relatedDocuments.some((document) => document.id === job.documentId)),
      events: eventMatches(data, [container.id, ...details?.items.flatMap((item) =>
        item.shipmentId ? [item.shipmentId] : []) ?? [], ...relatedDocuments.map((document) => document.id)]),
    };
  });
  const documentResults = documents.slice(0, filters.limit).map((document) => {
    const containerIds = documentContainerIds(data, document.id);
    return {
      ...document,
      containerIds,
      containers: containerIds.map((id) => getContainerDetails(data, id)).filter((item) => item !== undefined),
      printAttempts: data.printJobs.filter((job) => job.documentId === document.id),
      events: eventMatches(data, [document.id, document.batchId ?? "", ...containerIds]),
    };
  });
  const result = {
    criteria: filters,
    shipments: page(shipmentResults, shipments.length),
    containers: page(containerResults, containers.length),
    documents: page(documentResults, documents.length),
  };
  repository.appendAuditLog({
    operatorId: res.locals.operator.id,
    operatorName: res.locals.operator.name,
    id: randomUUID(),
    eventType: "SEARCHED",
    objectType: "SEARCH",
    objectId: JSON.stringify(filters),
    occurredAt: new Date().toISOString(),
    source: "API",
    changes: null,
    description: "Выполнен поиск отправлений, ёмкостей и документов",
  });
  res.json({ success: true, data: result });
});
