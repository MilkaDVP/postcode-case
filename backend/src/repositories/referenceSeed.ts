import { readFileSync } from "node:fs";
import { parse } from "csv-parse/sync";
import type { DatabaseSync } from "node:sqlite";
import type { DatabaseSnapshot } from "./database.types.js";
import type { ProcessingType } from "../shared/types/common.types.js";
import {
  attachmentTypes,
  containerCategories,
  containerCompatibility,
  mailRanks,
} from "../modules/references/referenceData.js";

function read(name: string): string {
  return readFileSync(new URL("../../data/reference/" + name, import.meta.url), "utf8");
}

function csv(name: string): Record<string, string>[] {
  return parse(read(name), { columns: true, skip_empty_lines: true });
}

type Model = { containerType: string; model: string; tareGrams: number | null; limitRule: string; note: string };
const catalog = JSON.parse(read("catalog.json")) as {
  models: Model[];
  allowedGroups: Record<string, Record<string, string>>;
  shipmentGroups: string[][];
};

export function addWorkbookShipments(seed: DatabaseSnapshot): void {
  const scenarioBarcodes = new Set(seed.shipments.map((s) => s.barcode));
  const kinds: Record<string, ProcessingType> = {
    "Приём": "ACCEPTANCE", "Возврат": "RETURN", "Досылка почты": "FORWARDING",
  };
  const groups = new Map(catalog.shipmentGroups.slice(2).map(([type, group]) => [type, group]));
  const timestamp = "2026-11-27T08:00:00.000Z";
  for (const [index, row] of csv("shipments.csv").entries()) {
    const barcode = row.barcode!;
    if (scenarioBarcodes.has(barcode)) continue;
    const processingType = kinds[row.origin!];
    const weightGrams = Number(row.weightGrams);
    if (!processingType || !barcode || !Number.isSafeInteger(weightGrams) || weightGrams < 0) {
      throw new Error("Invalid workbook record at row " + (index + 2));
    }
    const id = "workbook-" + (index + 2);
    const domestic = barcode.startsWith("IN") || barcode.endsWith("RU");
    const group = groups.get(row.mailType!);
    seed.shipments.push({
      id, barcode, originOffice: "114000", sourceSystem: "WORKBOOK_DEMO", processingType,
      mailType: row.mailType!, mailGroup: group === "ПК" ? "PK" : group === "ПО" ? "PO" : group ?? null,
      classification: domestic ? "Внутренняя" : "Международная", category: row.category!,
      rank: "Без разряда", dispatchMethod: row.dispatchMethod!, weightGrams,
      actualGrossWeightGrams: null, submitterGrossWeightGrams: null,
      destinationIndex: domestic ? "140000" : null, destinationCountryCode: domestic ? "643" : "112",
      storageExpiryDate: processingType === "ACCEPTANCE" ? "2026-11-26T00:00:00.000Z" : null,
      returnReason: processingType === "RETURN" ? "Демонстрационный возврат" : null,
      eligibilityStatus: "NEEDS_REVIEW", status: "RECEIVED", containerDirectionId: null,
      invoiceDirectionId: null, activeContainerId: null, createdAt: timestamp, updatedAt: timestamp,
    });
    seed.operations.push({
      id: "op-" + id, shipmentId: id, operationCode: processingType, operationName: row.origin!,
      operationDate: timestamp, source: "WORKBOOK_DEMO", reason: null, createdAt: timestamp,
    });
  }
}

export function replaceReferences(db: DatabaseSync): void {
  db.exec(`DELETE FROM container_compatibility; DELETE FROM container_attachment_types;
    DELETE FROM container_categories; DELETE FROM mail_ranks;
    DELETE FROM referenceRoutes; DELETE FROM referenceZones;
    DELETE FROM referenceModels; DELETE FROM referenceCompatibility;`);
  const zones: Record<string, string> = JSON.parse(read("zones.json"));
  const addZone = db.prepare("INSERT INTO referenceZones (id, indexRanges) VALUES (?, ?)");
  for (const [key, value] of Object.entries(zones)) addZone.run(key, value);
  const addRoute = db.prepare(`INSERT INTO referenceRoutes
    (sourceRow, originOffice, classification, mailType, category, rank, dispatchMethod, countryCodes, zoneId, containerDirectionId, invoiceDirectionId)
    VALUES ($sourceRow, $originOffice, $classification, $mailType, $category, $rank, $dispatchMethod, $countryCodes, $zoneId, $containerDirectionId, $invoiceDirectionId)`);
  for (const row of csv("routes.csv")) addRoute.run(row);
  const addModel = db.prepare("INSERT INTO referenceModels (containerType, model, tareGrams, limitRule, note) VALUES (?, ?, ?, ?, ?)");
  for (const m of catalog.models) addModel.run(m.containerType, m.model, m.tareGrams, m.limitRule, m.note);
  const addGroup = db.prepare("INSERT INTO referenceCompatibility (containerType, mailGroup, rule) VALUES (?, ?, ?)");
  for (const [type, groups] of Object.entries(catalog.allowedGroups)) {
    for (const [group, rule] of Object.entries(groups)) addGroup.run(type, group, rule);
  }

  const addRank = db.prepare("INSERT INTO mail_ranks (code, name, allowedMailTypes) VALUES (?, ?, ?)");
  for (const rank of mailRanks) addRank.run(rank.code, rank.name, rank.allowedMailTypes);

  const addCategory = db.prepare(`INSERT INTO container_categories
    (code, name, attachmentGroup, rule, priority) VALUES (?, ?, ?, ?, ?)`);
  for (const category of containerCategories) {
    addCategory.run(category.code, category.name, category.attachmentGroup, category.rule, category.priority);
  }

  const addAttachmentType = db.prepare(`INSERT INTO container_attachment_types
    (code, name, sourceGroup, rule, priority) VALUES (?, ?, ?, ?, ?)`);
  for (const attachmentType of attachmentTypes) {
    addAttachmentType.run(attachmentType.code, attachmentType.name, attachmentType.sourceGroup, attachmentType.rule, attachmentType.priority);
  }

  const addCategoryCompatibility = db.prepare(`INSERT INTO container_compatibility
    (categoryCode, containerType, allowed, sourceOrder) VALUES (?, ?, ?, ?)`);
  for (const item of containerCompatibility) {
    addCategoryCompatibility.run(item.categoryCode, item.containerType, Number(item.allowed), item.sourceOrder);
  }
}
