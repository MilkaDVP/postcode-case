import { Router } from "express";
import { z } from "zod";
import { addShipmentToContainer, autoAssignShipment, closeContainer, createContainer, removeContainerItem } from "../modules/containers/manageContainers.js";
import { repository } from "../repositories/repository.js";
import { AppError } from "../shared/errors/AppError.js";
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
  const container = createContainer(data, parsed.data);
  repository.write(data);
  res.status(201).json({ success: true, data: getContainerDetails(data, container.id) });
});

containersRouter.post("/auto-assign", (req, res) => {
  const parsed = assignmentSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new AppError("VALIDATION_ERROR", "Некорректные параметры распределения", 422, parsed.error.issues);
  }
  const data = repository.read();
  const assignment = autoAssignShipment(data, parsed.data.shipmentId, parsed.data.operatorId ?? null);
  repository.write(data);
  res.status(201).json({
    success: true,
    data: {
      ...assignment,
      container: getContainerDetails(data, assignment.container.id),
    },
  });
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
  const result = addShipmentToContainer(
    data,
    req.params.id!,
    parsed.data.shipmentId,
    parsed.data.operatorId ?? null,
  );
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
  const item = removeContainerItem(data, req.params.id!, req.params.itemId!);
  repository.write(data);
  res.json({ success: true, data: item });
});

containersRouter.post("/:id/close", (req, res) => {
  const parsed = closeSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new AppError("VALIDATION_ERROR", "Некорректные параметры закрытия ёмкости", 422, parsed.error.issues);
  }
  const data = repository.read();
  const container = closeContainer(data, req.params.id!, parsed.data);
  repository.write(data);
  res.json({ success: true, data: getContainerDetails(data, container.id) });
});
