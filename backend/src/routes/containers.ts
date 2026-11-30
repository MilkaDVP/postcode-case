import { Router } from "express";
import { z } from "zod";
import { addShipmentToContainer, autoAssignShipment, closeContainer, createContainer, removeContainerItem } from "../modules/containers/manageContainers.js";
import { repository } from "../repositories/repository.js";
import { AppError } from "../shared/errors/AppError.js";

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

function containerDetails(data: ReturnType<typeof repository.read>, containerId: string) {
  const container = data.containers.find((item) => item.id === containerId);
  if (!container) return undefined;
  const items = data.containerItems
    .filter((item) => item.containerId === containerId && item.removedAt === null)
    .map((item) => ({
      ...item,
      shipment: item.shipmentId === null
        ? null
        : data.shipments.find((shipment) => shipment.id === item.shipmentId) ?? null,
      childContainer: item.childContainerId === null
        ? null
        : data.containers.find((child) => child.id === item.childContainerId) ?? null,
    }));
  return {
    ...container,
    items,
    itemCount: items.length,
    containerType: data.containerTypes.find((item) => item.id === container.containerTypeId) ?? null,
    containerModel: data.containerModels.find((item) => item.id === container.containerModelId) ?? null,
  };
}

containersRouter.get("/", (_req, res) => {
  const data = repository.read();
  const containers = data.containers
    .map((container) => containerDetails(data, container.id))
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
  res.status(201).json({ success: true, data: containerDetails(data, container.id) });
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
      container: containerDetails(data, assignment.container.id),
    },
  });
});

containersRouter.get("/:id", (req, res) => {
  const data = repository.read();
  const container = containerDetails(data, req.params.id);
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
      container: containerDetails(data, result.container.id),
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
  res.json({ success: true, data: containerDetails(data, container.id) });
});
