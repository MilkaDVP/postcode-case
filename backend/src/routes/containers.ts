import { attributeAudit } from "../modules/audit/attributeAudit.js";
import { Router } from "express";
import { z } from "zod";
import { addShipmentToContainer, autoAssignShipment, closeContainer, createContainer, removeContainerItem, updateContainer } from "../modules/containers/manageContainers.js";
import { repository } from "../repositories/repository.js";
import { AppError } from "../shared/errors/AppError.js";
import type { ContainerCatalog } from "@postcode/contracts";
import { refreshDocuments } from "../modules/documents/manageDocuments.js";
import { getContainerDetails } from "../modules/containers/queryContainers.js";

export const containersRouter = Router();

const createSchema = z.object({
  originOffice: z.string().trim().min(1),
  directionId: z.string().trim().min(1),
  containerTypeId: z.string().trim().min(1),
  containerModelId: z.string().trim().min(1),
  barcode: z.string().trim().min(1).optional(),
}).strict();
const assignmentSchema = z.object({
  shipmentId: z.string().trim().min(1),
  operatorId: z.string().trim().min(1).optional(),
}).strict();
const updateSchema = z.object({
  containerTypeId: z.string().trim().min(1).optional(),
  containerModelId: z.string().trim().min(1).optional(),
  containerNumber: z.string().trim().min(1).nullable().optional(),
  sealNumber: z.string().trim().min(1).nullable().optional(),
}).strict().refine((input) => Object.keys(input).length > 0, "Укажите хотя бы один реквизит");
const closeSchema = z.object({
  containerNumber: z.string().trim().min(1).optional(),
  sealNumber: z.string().trim().min(1).optional(),
}).strict();

containersRouter.get("/", (_req, res) => {
  const data = repository.read();
  const containers = data.containers
    .map((container) => getContainerDetails(data, container.id))
    .filter((container) => container !== undefined);
  res.json({ success: true, data: containers });
});

containersRouter.post("/", (req, res) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new AppError("VALIDATION_ERROR", "Некорректные параметры ёмкости", 422, parsed.error.issues);
  }
  const data = repository.read();
  const auditStart = data.auditLogs.length;
  const container = createContainer(data, parsed.data);
  attributeAudit(data.auditLogs, auditStart, res.locals.operator);
  repository.write(data);
  res.status(201).json({ success: true, data: getContainerDetails(data, container.id) });
});

containersRouter.post("/auto-assign", (req, res) => {
  const parsed = assignmentSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new AppError("VALIDATION_ERROR", "Некорректные параметры распределения", 422, parsed.error.issues);
  }
  const data = repository.read();
  const auditStart = data.auditLogs.length;
  const assignment = autoAssignShipment(data, parsed.data.shipmentId, res.locals.operator.id);
  attributeAudit(data.auditLogs, auditStart, res.locals.operator);
  repository.write(data);
  res.status(201).json({
    success: true,
    data: {
      ...assignment,
      container: getContainerDetails(data, assignment.container.id),
    },
  });
});

containersRouter.get("/catalog", (_req, res) => {
  const { containerTypes: types, containerModels: models } = repository.read();
  const data: ContainerCatalog = { types, models };
  res.json({ success: true, data });
});

containersRouter.patch("/:id", (req, res) => {
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new AppError("VALIDATION_ERROR", "Проверьте реквизиты ёмкости", 422, parsed.error.issues);
  }
  const data = repository.read();
  const auditStart = data.auditLogs.length;
  const container = updateContainer(data, req.params.id!, parsed.data);
  refreshDocuments(data);
  attributeAudit(data.auditLogs, auditStart, res.locals.operator);
  repository.write(data);
  res.json({ success: true, data: getContainerDetails(data, container.id) });
});

containersRouter.get("/:id", (req, res) => {
  const data = repository.read();
  const container = getContainerDetails(data, req.params.id);
  if (!container) throw new AppError("CONTAINER_NOT_FOUND", "Ёмкость не найдена", 404);
  res.json({ success: true, data: container });
});

containersRouter.post("/:id/items", (req, res) => {
  const parsed = assignmentSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new AppError("VALIDATION_ERROR", "Некорректные параметры вложения", 422, parsed.error.issues);
  }
  const data = repository.read();
  const auditStart = data.auditLogs.length;
  const result = addShipmentToContainer(
    data,
    req.params.id!,
    parsed.data.shipmentId,
    res.locals.operator.id,
  );
  attributeAudit(data.auditLogs, auditStart, res.locals.operator);
  repository.write(data);
  res.status(201).json({
    success: true,
    data: {
      item: result.item,
      container: getContainerDetails(data, result.container.id),
    },
  });
});

containersRouter.delete("/:id/items/:itemId", (req, res) => {
  const data = repository.read();
  const auditStart = data.auditLogs.length;
  const item = removeContainerItem(data, req.params.id!, req.params.itemId!);
  attributeAudit(data.auditLogs, auditStart, res.locals.operator);
  repository.write(data);
  res.json({ success: true, data: item });
});

containersRouter.post("/:id/close", (req, res) => {
  const parsed = closeSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new AppError("VALIDATION_ERROR", "Некорректные параметры закрытия ёмкости", 422, parsed.error.issues);
  }
  const data = repository.read();
  const auditStart = data.auditLogs.length;
  const container = closeContainer(data, req.params.id!, parsed.data);
  attributeAudit(data.auditLogs, auditStart, res.locals.operator);
  repository.write(data);
  res.json({ success: true, data: getContainerDetails(data, container.id) });
});
