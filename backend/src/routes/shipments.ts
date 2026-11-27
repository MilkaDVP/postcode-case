import { Router } from "express";
import { z } from "zod";
import { SqliteRepository } from "../repositories/sqliteRepository.js";
import { env } from "../config/env.js";
import { AppError } from "../shared/errors/AppError.js";

const repository = new SqliteRepository(env.databaseFile, env.schemaFile);
export const shipmentsRouter = Router();

const updateShipmentSchema = z.object({
  weightGrams: z.number().int().nonnegative().optional(),
  destinationIndex: z.string().nullable().optional(),
  destinationCountryCode: z.string().nullable().optional(),
  mailType: z.string().min(1).optional(),
  classification: z.string().min(1).optional(),
  category: z.string().min(1).optional(),
  rank: z.string().nullable().optional(),
  dispatchMethod: z.string().min(1).optional(),
  processingType: z.enum(["ACCEPTANCE", "RETURN", "FORWARDING"]).optional(),
}).strict().refine((value) => Object.keys(value).length > 0, {
  message: "Передайте хотя бы одно поле для изменения",
});

shipmentsRouter.get("/:barcode/operations", (req, res) => {
  const data = repository.read();
  const shipment = data.shipments.find((item) => item.barcode === req.params.barcode);
  if (!shipment) {
    throw new AppError("SHIPMENT_NOT_FOUND", "Отправление с указанным ШИ не найдено", 404);
  }
  const operations = data.operations
    .filter((item) => item.shipmentId === shipment.id)
    .sort((left, right) => left.operationDate.localeCompare(right.operationDate));
  res.json({ success: true, data: operations });
});

shipmentsRouter.get("/:barcode", (req, res) => {
  const shipment = repository.read().shipments.find((item) => item.barcode === req.params.barcode);
  if (!shipment) {
    throw new AppError("SHIPMENT_NOT_FOUND", "Отправление с указанным ШИ не найдено", 404);
  }
  res.json({ success: true, data: shipment });
});

shipmentsRouter.patch("/:id", (req, res) => {
  const parsed = updateShipmentSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new AppError("VALIDATION_ERROR", "Некорректные данные отправления", 422, parsed.error.issues);
  }
  const input = parsed.data;
  const data = repository.read();
  const shipment = data.shipments.find((item) => item.id === req.params.id);
  if (!shipment) {
    throw new AppError("SHIPMENT_NOT_FOUND", "Отправление не найдено", 404);
  }

  if (shipment.activeContainerId !== null) {
    throw new AppError(
      "SHIPMENT_ASSIGNED",
      "Сначала исключите отправление из открытой ёмкости перед изменением данных",
      409,
    );
  }

  Object.assign(shipment, input);
  shipment.updatedAt = new Date().toISOString();
  repository.write(data);
  res.json({ success: true, data: shipment });
});
