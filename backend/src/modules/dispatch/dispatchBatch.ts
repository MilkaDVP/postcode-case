import { randomUUID } from "node:crypto";
import type { DispatchRecord, Document } from "@postcode/contracts";
import type { DatabaseSnapshot } from "../../repositories/database.types.js";
import { AppError } from "../../shared/errors/AppError.js";
import { assertCompatible } from "../containers/manageContainers.js";
import { refreshDocuments } from "../documents/manageDocuments.js";

function conflict(code: string, message: string, details?: unknown): never {
  throw new AppError(code, message, 409, details);
}

function latestDocument(data: DatabaseSnapshot, document: Document): Document {
  return data.documents
    .filter((candidate) => candidate.documentType === document.documentType
      && (document.documentType === "FORM_23A"
        ? candidate.batchId === document.batchId
        : candidate.containerId === document.containerId))
    .sort((a, b) => b.version - a.version)[0]!;
}

export function latestPrintSucceeded(data: DatabaseSnapshot, documentId: string): boolean {
  const latestAttempt = data.printJobs
    .filter((job) => job.documentId === documentId)
    .sort((a, b) => b.attemptNumber - a.attemptNumber)[0];
  return latestAttempt?.result === "SUCCESS";
}

export function latestContainerLabel(data: DatabaseSnapshot, containerId: string) {
  return data.documents.filter(doc => doc.documentType === "CONTAINER_LABEL" && doc.containerId === containerId)
    .sort((a, b) => b.version - a.version)[0];
}

export function dispatchBatch(
  data: DatabaseSnapshot,
  documentId: string,
  operatorId: string | null = null,
  now = new Date().toISOString(),
): DispatchRecord {
  refreshDocuments(data, now);
  const document = data.documents.find((item) => item.id === documentId);
  if (!document) throw new AppError("DOCUMENT_NOT_FOUND", "Накладная не найдена", 404);
  if (document.documentType !== "FORM_23A" || !document.batchId) {
    throw new AppError("INVALID_DISPATCH_DOCUMENT", "Для передачи требуется накладная формы 23-а", 422);
  }
  if (data.dispatches.some((item) => item.documentId === document.id || item.batchId === document.batchId)) {
    conflict("BATCH_ALREADY_DISPATCHED", "Эта партия уже передана");
  }
  if (latestDocument(data, document).id !== document.id) {
    conflict("DOCUMENT_NOT_LATEST", "Для передачи требуется последняя версия накладной");
  }
  if (document.status !== "PRINTED" || !latestPrintSucceeded(data, document.id)) {
    conflict("INVOICE_NOT_PRINTED", "Перед передачей необходимо успешно распечатать актуальную накладную");
  }

  const containerIds = data.documentContainers
    .filter((item) => item.documentId === document.id)
    .map((item) => item.containerId);
  if (containerIds.length === 0) conflict("EMPTY_DISPATCH", "В накладной нет ёмкостей");

  const problems: Array<{ containerId: string; reason: string }> = [];
  for (const containerId of containerIds) {
    const container = data.containers.find((item) => item.id === containerId);
    if (!container) {
      problems.push({ containerId, reason: "Ёмкость из накладной не найдена" });
      continue;
    }
    if (container.status !== "DOCUMENTED") {
      problems.push({ containerId, reason: "Ёмкость должна быть закрыта и документирована" });
    }
    const items = data.containerItems.filter((item) =>
      item.containerId === containerId && item.removedAt === null);
    if (items.length === 0 || items.some((item) => item.shipmentId === null || item.childContainerId !== null)) {
      problems.push({ containerId, reason: "В ёмкости должен быть поддерживаемый состав отправлений" });
    }
    const label = latestContainerLabel(data, containerId);
    if (!label || latestDocument(data, label).id !== label.id
      || label.status !== "PRINTED"
    || !latestPrintSucceeded(data, label.id)) {
      problems.push({ containerId, reason: "Требуется актуальная успешно распечатанная этикетка" });
    }
    const model = data.containerModels.find((item) => item.id === container.containerModelId);
    const contentsWeight = items.reduce((total, item) => {
    const shipment = data.shipments.find((candidate) => candidate.id === item.shipmentId);
    return total + (shipment?.weightGrams ?? 0);
    }, 0);
    if (!model || container.grossWeightGrams > model.maxWeightGrams
    || container.grossWeightGrams !== container.tareWeightGrams + contentsWeight) {
    problems.push({ containerId, reason: "Проверьте модель и массу брутто ёмкости" });
    }
    for (const item of items) {
      if (!item.shipmentId) continue;
      const shipment = data.shipments.find((candidate) => candidate.id === item.shipmentId);
      if (!shipment || shipment.activeContainerId !== containerId || shipment.status === "DISPATCHED") {
        problems.push({ containerId, reason: "Состав ёмкости содержит недоступное отправление" });
    } else if (shipment.status !== "ASSIGNED" || shipment.eligibilityStatus !== "ELIGIBLE"
      || shipment.originOffice !== container.originOffice
      || shipment.containerDirectionId !== container.directionId) {
      problems.push({ containerId, reason: "Отправление не допущено или не соответствует направлению ёмкости" });
    } else {
      try {
        assertCompatible(data, container.containerTypeId, shipment);
      } catch (error) {
        if (!(error instanceof AppError)) throw error;
        problems.push({ containerId, reason: error.message });
      }
      }
    }
  }
  if (problems.length > 0) {
    conflict("DISPATCH_NOT_READY", "Партия не готова к передаче", problems);
  }

  const dispatch: DispatchRecord = {
    id: randomUUID(),
    documentId: document.id,
    batchId: document.batchId,
    operatorId,
    dispatchedAt: now,
    createdAt: now,
  };
  data.dispatches.push(dispatch);
  for (const containerId of containerIds) {
    const container = data.containers.find((item) => item.id === containerId)!;
    container.status = "DISPATCHED";
    container.updatedAt = now;
    for (const item of data.containerItems.filter((candidate) =>
      candidate.containerId === containerId && candidate.removedAt === null)) {
      const shipment = data.shipments.find((candidate) => candidate.id === item.shipmentId);
      if (shipment) {
        shipment.status = "DISPATCHED";
        shipment.updatedAt = now;
        data.auditLogs.push({
          id: randomUUID(),
          eventType: "DISPATCHED",
          objectType: "SHIPMENT",
          objectId: shipment.id,
          occurredAt: now,
          source: "API",
          changes: JSON.stringify({ dispatchId: dispatch.id, batchId: dispatch.batchId, containerId }),
          description: "Отправление передано водителю",
        });
      }
    }
    data.auditLogs.push({
      id: randomUUID(),
      eventType: "DISPATCHED",
      objectType: "CONTAINER",
      objectId: containerId,
      occurredAt: now,
      source: "API",
      changes: JSON.stringify({ dispatchId: dispatch.id, batchId: dispatch.batchId }),
      description: "Ёмкость передана водителю",
    });
  }
  data.auditLogs.push({
    id: randomUUID(),
    eventType: "DISPATCHED",
    objectType: "BATCH",
    objectId: dispatch.batchId,
    occurredAt: now,
    source: "API",
    changes: JSON.stringify({ dispatchId: dispatch.id, documentId: document.id, containerIds, operatorId }),
    description: "Партия передана водителю",
  });
  return dispatch;
}
