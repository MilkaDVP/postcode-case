import { attributeAudit } from "../modules/audit/attributeAudit.js";
import { Router } from "express";
import { z } from "zod";
import { dispatchBatch } from "../modules/dispatch/dispatchBatch.js";
import { repository } from "../repositories/repository.js";
import { AppError } from "../shared/errors/AppError.js";

export const dispatchRouter = Router();

const dispatchSchema = z.object({
  documentId: z.string().trim().min(1),
  operatorId: z.string().trim().min(1).nullable().optional(),
}).strict();

dispatchRouter.get("/", (_req, res) => {
  const data = repository.read();
  const dispatches = data.dispatches
    .slice()
    .sort((a, b) => b.dispatchedAt.localeCompare(a.dispatchedAt))
    .map((dispatch) => ({
      ...dispatch,
      document: data.documents.find((item) => item.id === dispatch.documentId) ?? null,
      containerIds: data.documentContainers
        .filter((item) => item.documentId === dispatch.documentId)
        .map((item) => item.containerId),
    }));
  res.json({ success: true, data: dispatches });
});

dispatchRouter.post("/", (req, res) => {
  const parsed = dispatchSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new AppError("VALIDATION_ERROR", "Некорректные параметры передачи партии", 422, parsed.error.issues);
  }
  const data = repository.read();
  const auditStart = data.auditLogs.length;
  const dispatch = dispatchBatch(data, parsed.data.documentId, res.locals.operator.id);
  attributeAudit(data.auditLogs, auditStart, res.locals.operator);
  repository.write(data);
  res.status(201).json({
    success: true,
    data: {
      ...dispatch,
      document: data.documents.find((item) => item.id === dispatch.documentId) ?? null,
      containerIds: data.documentContainers
        .filter((item) => item.documentId === dispatch.documentId)
        .map((item) => item.containerId),
    },
  });
});
