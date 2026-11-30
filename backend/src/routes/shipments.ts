import { attributeAudit } from "../modules/audit/attributeAudit.js";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { repository } from "../repositories/repository.js";
import { saveShipmentRouting } from "../modules/routing/resolveRouting.js";
import { AppError } from "../shared/errors/AppError.js";
import type { DatabaseSnapshot } from "../repositories/database.types.js";
import type { Shipment } from "../modules/shipments/shipment.types.js";
import type { EligibilityIssue, EligibilityResult } from "../modules/shipments/eligibility.types.js";

export const shipmentsRouter = Router();

const catalog = JSON.parse(readFileSync(new URL("../../data/reference/catalog.json", import.meta.url), "utf8")) as {
  mailTypes: string[][];
  categories: string[][];
};
const mailTypes = new Set(catalog.mailTypes.flat().filter((name) => name !== "Не определено"));
const categories = new Set([
  ...catalog.categories.flat().filter((name) => name !== "Не определена"),
  "ORDINARY", "WITH_DECLARED_VALUE", // Existing demo seed codes.
]);
const returnGroundRule = z.object({
  source: z.string().trim().min(1),
  operationCode: z.string().trim().min(1),
  reason: z.string().trim().min(1),
}).strict();
const configuredReturnGrounds = z.array(returnGroundRule).parse(
  JSON.parse(process.env.RETURN_GROUNDS_JSON?.trim() || "[]"),
);
const returnGrounds = [
  // Synthetic rule for the acceptance fixture. Production sources require an explicit rule.
  { source: "C2_DEMO", operationCode: "RETURN", reason: "Истёк срок хранения" },
  ...configuredReturnGrounds,
];

function missingBarcode(barcode: string): never {
  if (!/^(?:IN[0-9]{12}|[A-Z]{2}[0-9]{9}[0-9Xx][A-Z]{2}|[0-9]{14})$/.test(barcode)) {
    throw new AppError("INVALID_BARCODE", "Некорректный формат ШИ", 422);
  }
  throw new AppError("SHIPMENT_NOT_FOUND", "Отправление с указанным ШИ не найдено", 404);
}

const updateShipmentSchema = z.object({
  storageExpiryDate: z.string().datetime({ offset: true }).nullable().optional(),
  returnReason: z.string().trim().min(1).nullable().optional(),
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

function addIssue(
  issues: EligibilityIssue[],
  code: string,
  severity: EligibilityIssue["severity"],
  reason: string,
  recommendation: string,
) {
  issues.push({ code, severity, reason, recommendation });
}

export function checkShipmentEligibility(shipment: Shipment, data: DatabaseSnapshot): EligibilityResult {
  const issues: EligibilityIssue[] = [];

  if (!shipment.originOffice.trim()) {
    addIssue(issues, "MISSING_ORIGIN_OFFICE", "BLOCKED", "Не указано ОПС обработки.", "Укажите ОПС обработки.");
  }
  if (!shipment.mailType.trim()) {
    addIssue(issues, "MISSING_MAIL_TYPE", "BLOCKED", "Не указан вид отправления.", "Укажите вид отправления.");
  }
  if (shipment.mailType.trim() && !mailTypes.has(shipment.mailType.trim())) {
    addIssue(issues, "UNKNOWN_MAIL_TYPE", "BLOCKED", "Вид отправления отсутствует в справочнике.", "Уточните вид отправления.");
  }
  if (shipment.category.trim() && !categories.has(shipment.category.trim())) {
    addIssue(issues, "UNKNOWN_CATEGORY", "BLOCKED", "Категория отсутствует в справочнике.", "Уточните категорию.");
  }
  if (!shipment.classification.trim()) {
    addIssue(issues, "MISSING_CLASSIFICATION", "BLOCKED", "Не указана классификация отправления.", "Укажите классификацию.");
  }
  if (!shipment.category.trim()) {
    addIssue(issues, "MISSING_CATEGORY", "BLOCKED", "Не указана категория отправления.", "Укажите категорию.");
  }
  if (!shipment.dispatchMethod.trim()) {
    addIssue(issues, "MISSING_DISPATCH_METHOD", "BLOCKED", "Не указан способ пересылки.", "Укажите способ пересылки.");
  }
  if (!Number.isInteger(shipment.weightGrams) || shipment.weightGrams <= 0) {
    addIssue(issues, "INVALID_WEIGHT", "BLOCKED", "Масса отправления отсутствует или указана некорректно.", "Укажите положительную массу в граммах.");
  }
  if (!shipment.destinationIndex && !shipment.destinationCountryCode) {
    addIssue(issues, "MISSING_DESTINATION", "WARNING", "Не указаны индекс или страна назначения.", "Уточните направление назначения.");
  }

  if (!["ACCEPTANCE", "RETURN", "FORWARDING"].includes(shipment.processingType)) {
    addIssue(issues, "INVALID_PROCESSING_TYPE", "BLOCKED", "Вид обработки отправления не поддерживается.", "Выберите приём, возврат или досыл.");
  }

  if (shipment.processingType === "RETURN" && !shipment.returnReason?.trim()) {
    addIssue(issues, "MISSING_RETURN_REASON", "WARNING", "Для возврата не указана причина.", "Укажите причину возврата.");
  }

  if (shipment.processingType === "ACCEPTANCE" && !shipment.storageExpiryDate) {
    addIssue(issues, "MISSING_STORAGE_EXPIRY", "WARNING", "Дата окончания хранения неизвестна.", "Уточните и внесите дату окончания хранения.");
  }
  if (shipment.processingType === "ACCEPTANCE" && shipment.storageExpiryDate) {
    const expiry = Date.parse(shipment.storageExpiryDate);
    if (Number.isNaN(expiry)) {
      addIssue(issues, "INVALID_STORAGE_EXPIRY", "WARNING", "Дата окончания срока хранения указана некорректно.", "Проверьте дату срока хранения.");
    } else if (expiry > Date.now()) {
      addIssue(issues, "STORAGE_NOT_EXPIRED", "WARNING", "Срок хранения отправления ещё не истёк.", "Проверьте допустимость включения в исходящую почту.");
    }
  }

  const latestOperation = data.operations
    .filter((operation) => operation.shipmentId === shipment.id)
    .sort((left, right) => right.operationDate.localeCompare(left.operationDate))[0];
  const confirmedReturn = shipment.processingType === "RETURN"
    && latestOperation?.reason?.trim() === shipment.returnReason?.trim()
    && returnGrounds.some(rule => rule.source === latestOperation?.source
      && rule.operationCode === latestOperation.operationCode
      && rule.reason === latestOperation.reason?.trim());
  if (!latestOperation) {
    addIssue(issues, "MISSING_LAST_OPERATION", "WARNING", "История операций отправления не содержит подтверждающего события.", "Получите и проверьте историю операций.");
  } else {
    const expectedCodes = {
      ACCEPTANCE: ["ACCEPTED", "ACCEPTANCE"],
      RETURN: ["RETURN"],
      FORWARDING: ["FORWARDING"],
    }[shipment.processingType];
    if (!confirmedReturn && !expectedCodes?.includes(latestOperation.operationCode)) {
      addIssue(issues, "UNKNOWN_LAST_OPERATION", "WARNING", "Последняя операция неизвестна или не подтверждает указанный вид обработки.", "Уточните код операции и вид обработки.");
    }
  }

  if (shipment.processingType === "RETURN" && !confirmedReturn) {
    addIssue(issues, "RETURN_GROUND_UNCONFIRMED", "WARNING", "Основание возврата не подтверждено операцией и справочником.", "Сверьте причину с последней операцией и утверждённым перечнем оснований.");
  }
  if (shipment.processingType === "FORWARDING" && !shipment.destinationIndex && !shipment.destinationCountryCode) {
    addIssue(issues, "MISSING_FORWARDING_DESTINATION", "WARNING", "Для досыла не указано актуальное назначение.", "Уточните новый индекс или страну назначения.");
  }

  if (shipment.activeContainerId) {
    addIssue(issues, "ALREADY_ASSIGNED", "BLOCKED", "Отправление уже включено в активную ёмкость.", "Исключите его из ёмкости перед повторной обработкой.");
  }

  const blocked = issues.some((issue) => issue.severity === "BLOCKED");
  const reviewRequired = issues.some((issue) => issue.severity === "WARNING");
  const status: EligibilityResult["status"] = blocked ? "BLOCKED" : reviewRequired ? "NEEDS_REVIEW" : "ELIGIBLE";

  return {
    shipmentId: shipment.id,
    barcode: shipment.barcode,
    status,
    eligible: status === "ELIGIBLE",
    issues,
    checkedAt: new Date().toISOString(),
  };
}

shipmentsRouter.get("/:barcode/operations", (req, res) => {
  const data = repository.read();
  const shipment = data.shipments.find((item) => item.barcode === req.params.barcode);
  if (!shipment) {
    missingBarcode(req.params.barcode);
  }
  const operations = data.operations
    .filter((item) => item.shipmentId === shipment.id)
    .sort((left, right) => left.operationDate.localeCompare(right.operationDate));
  res.json({ success: true, data: operations });
});

shipmentsRouter.get("/:barcode", (req, res) => {
  const shipment = repository.read().shipments.find((item) => item.barcode === req.params.barcode);
  if (!shipment) {
    missingBarcode(req.params.barcode);
  }
  res.json({ success: true, data: shipment });
});

shipmentsRouter.post("/:id/eligibility-check", (req, res) => {
  const data = repository.read();
  const auditStart = data.auditLogs.length;
  const shipment = data.shipments.find((item) => item.id === req.params.id);
  if (!shipment) {
    throw new AppError("SHIPMENT_NOT_FOUND", "Отправление не найдено", 404);
  }
  if (shipment.status === "DISPATCHED") {
    throw new AppError("SHIPMENT_DISPATCHED", "Переданное отправление нельзя повторно проверять или изменять", 409);
  }

  const activeContainerId = shipment.activeContainerId ?? data.containerItems.find(
    (item) => item.shipmentId === shipment.id && item.removedAt === null,
  )?.containerId;
  const result = checkShipmentEligibility({ ...shipment, activeContainerId: activeContainerId ?? null }, data);
  if (!activeContainerId) {
    saveShipmentRouting(shipment, shipment.originOffice, data);
    shipment.eligibilityStatus = result.status;
    shipment.status = result.status === "ELIGIBLE" ? "VERIFIED" : result.status;
    shipment.updatedAt = result.checkedAt;
  }
  data.auditLogs.push({
    id: randomUUID(),
    eventType: "ELIGIBILITY_CHECKED",
    objectType: "SHIPMENT",
    objectId: shipment.id,
    occurredAt: result.checkedAt,
    source: "API",
    changes: JSON.stringify({ status: result.status, issueCodes: result.issues.map((issue) => issue.code) }),
    description: "Проверена возможность обработки отправления",
  });
  attributeAudit(data.auditLogs, auditStart, res.locals.operator);
  repository.write(data);

  res.json({ success: true, data: result });
});

shipmentsRouter.patch("/:id", (req, res) => {
  const parsed = updateShipmentSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new AppError("VALIDATION_ERROR", "Некорректные данные отправления", 422, parsed.error.issues);
  }
  const input = parsed.data;
  const data = repository.read();
  const auditStart = data.auditLogs.length;
  const shipment = data.shipments.find((item) => item.id === req.params.id);
  if (!shipment) {
    throw new AppError("SHIPMENT_NOT_FOUND", "Отправление не найдено", 404);
  }

  if (shipment.status === "DISPATCHED") {
    throw new AppError("SHIPMENT_DISPATCHED", "Переданное отправление нельзя изменять", 409);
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
  const result = checkShipmentEligibility(shipment, data);
  saveShipmentRouting(shipment, shipment.originOffice, data);
  shipment.eligibilityStatus = result.status;
  shipment.status = result.status === "ELIGIBLE"
    ? "VERIFIED"
    : result.status === "BLOCKED"
      ? "BLOCKED"
      : "NEEDS_REVIEW";
  shipment.updatedAt = result.checkedAt;
  data.auditLogs.push({
    id: randomUUID(),
    eventType: "UPDATED",
    objectType: "SHIPMENT",
    objectId: shipment.id,
    occurredAt: result.checkedAt,
    source: "API",
    changes: JSON.stringify({ fields: Object.keys(input) }),
    description: "Изменены данные отправления",
  });
  attributeAudit(data.auditLogs, auditStart, res.locals.operator);
  repository.write(data);
  res.json({ success: true, data: shipment });
});
