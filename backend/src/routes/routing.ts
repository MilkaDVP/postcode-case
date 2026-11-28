import { Router } from "express";
import { z } from "zod";
import { repository } from "../repositories/repository.js";
import { saveShipmentRouting } from "../modules/routing/resolveRouting.js";
import { AppError } from "../shared/errors/AppError.js";

export const routingRouter = Router();

const resolveSchema = z.object({
  shipmentId: z.string().trim().min(1),
  originOffice: z.string().trim().min(1).optional(),
}).strict();

routingRouter.post("/resolve", (req, res) => {
  const parsed = resolveSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new AppError("VALIDATION_ERROR", "Некорректные параметры маршрутизации", 422, parsed.error.issues);
  }

  const data = repository.read();
  const shipment = data.shipments.find((item) => item.id === parsed.data.shipmentId);
  if (!shipment) {
    throw new AppError("SHIPMENT_NOT_FOUND", "Отправление не найдено", 404);
  }

  const resolution = saveShipmentRouting(shipment, parsed.data.originOffice ?? shipment.originOffice, data);
  shipment.updatedAt = new Date().toISOString();
  repository.write(data);
  res.json({ success: true, data: resolution });
});
