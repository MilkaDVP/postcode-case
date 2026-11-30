import { repository } from "./repositories/repository.js";
import express from "express";
import { authRouter, requireOperator } from "./routes/auth.js";
import { assistantRouter } from "./routes/assistant.js";
import { healthRouter } from "./routes/health.js";
import { routingRouter } from "./routes/routing.js";
import { shipmentsRouter } from "./routes/shipments.js";
import { documentsRouter } from "./routes/documents.js";
import { containersRouter } from "./routes/containers.js";
import { dispatchRouter } from "./routes/dispatch.js";
import { searchRouter } from "./routes/search.js";
import { errorHandler, notFoundHandler } from "./shared/middleware/errors.js";
import { z } from "zod";
import { AppError } from "./shared/errors/AppError.js";

const historyDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}, "Укажите корректную дату в формате ГГГГ-ММ-ДД");

export function createApp() {
  const app = express();
  app.use(express.json({ limit: "1mb" }));

  app.use("/api/health", healthRouter);
  app.use("/api/auth", authRouter);
  app.use("/api", requireOperator);
  app.use("/api/assistant", assistantRouter);
  app.use("/api/routing", routingRouter);
  app.use("/api/shipments", shipmentsRouter);
  app.get("/api/references", (_req, res) => {
    res.json({ success: true, data: repository.getReferenceData() });
  });
  app.use("/api/containers", containersRouter);
  app.use("/api/documents", documentsRouter);
  app.use("/api/dispatch", dispatchRouter);
  app.use("/api/search", searchRouter);

  app.get("/api/history", (req, res) => {
    const parsed = z.object({
      q: z.string().trim().optional(),
      objectType: z.string().trim().min(1).optional(),
      eventType: z.enum([
        "CREATED", "UPDATED", "STATUS_CHANGED", "SEARCHED", "ELIGIBILITY_CHECKED",
        "DOCUMENT_GENERATED", "PRINT_ATTEMPTED", "DISPATCHED",
      ]).optional(),
      dateFrom: historyDate.optional(),
      dateTo: historyDate.optional(),
      limit: z.coerce.number().int().min(1).max(200).default(200),
    }).strict().safeParse(req.query);
    if (!parsed.success) {
      throw new AppError("VALIDATION_ERROR", "Некорректные параметры истории", 422, parsed.error.issues);
    }
    const { q, objectType, eventType, dateFrom, dateTo, limit } = parsed.data;
    if (dateFrom && dateTo && dateFrom > dateTo) {
      throw new AppError("VALIDATION_ERROR", "Дата начала не может быть позже даты окончания", 422);
    }
    const query = q?.toLowerCase();
    const snapshot = repository.read();
    const names = new Map<string, string>([
      ...snapshot.shipments.map(item => [`SHIPMENT:${item.id}`, `Отправление ${item.barcode}`] as const),
      ...snapshot.containers.map(item => [`CONTAINER:${item.id}`, `Ёмкость ${item.barcode ?? item.id}`] as const),
      ...snapshot.documents.map(item => [`DOCUMENT:${item.id}`,
        `${item.documentType === "FORM_23A" ? "Накладная" : "Ярлык"} № ${item.documentNumber ?? item.id}`] as const),
    ]);
    const objectLabel = (event: typeof snapshot.auditLogs[number]) => event.objectType === "SEARCH" ? "Поиск по журналу"
      : event.objectType === "BATCH" ? `Партия ${event.objectId}`
      : names.get(`${event.objectType}:${event.objectId}`) ?? event.objectId;
    const data = snapshot.auditLogs
      .filter((event) => {
        const eventDate = event.occurredAt.slice(0, 10);
        if (dateFrom && eventDate < dateFrom) return false;
        if (dateTo && eventDate > dateTo) return false;
        if (objectType && event.objectType !== objectType) return false;
        if (eventType && event.eventType !== eventType) return false;
        if (query && ![
          event.occurredAt,
          event.objectId,
          objectLabel(event),
          event.objectType,
          event.eventType,
          event.description ?? "",
          event.operatorName ?? "",
          event.changes ?? "",
        ].some((value) => value.toLowerCase().includes(query))) return false;
        return true;
      })
      .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt) || b.id.localeCompare(a.id))
      .slice(0, limit)
      .map(event => ({ ...event, objectLabel: objectLabel(event) }));
    res.json({ success: true, data });
  });

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
