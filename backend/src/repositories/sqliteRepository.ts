import { OperatorStore } from "../modules/auth/operatorStore.js";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { DatabaseSnapshot } from "./database.types.js";
import type { AuditLog } from "../modules/audit/audit.types.js";
import {
  attachmentTypes,
  containerCategories,
  containerCompatibility,
  mailRanks,
} from "../modules/references/referenceData.js";

type Row = Record<string, string | number | null>;

export class SqliteRepository {
  readonly operators: OperatorStore;
  private readonly database: DatabaseSync;

  constructor(databaseFile: string, schemaFile: string) {
    const resolvedDatabaseFile = databaseFile === ":memory:"
      ? databaseFile
      : path.resolve(process.cwd(), databaseFile);
    if (resolvedDatabaseFile !== ":memory:") {
      fs.mkdirSync(path.dirname(resolvedDatabaseFile), { recursive: true });
    }

    this.database = new DatabaseSync(resolvedDatabaseFile);
    this.database.exec("PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON");
    const resolvedSchemaFile = path.resolve(process.cwd(), schemaFile);
    this.database.exec(fs.readFileSync(resolvedSchemaFile, "utf8"));
    const auditTable = this.database.prepare(
      "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'auditLogs'",
    ).get() as { sql: string } | undefined;
    if (auditTable && !auditTable.sql.includes("'SEARCHED'")) {
      this.database.exec(`
        BEGIN IMMEDIATE;
        CREATE TABLE auditLogs_migrated (
          id TEXT PRIMARY KEY NOT NULL,
          eventType TEXT NOT NULL CHECK (eventType IN ('CREATED', 'UPDATED', 'STATUS_CHANGED', 'SEARCHED', 'ELIGIBILITY_CHECKED', 'DOCUMENT_GENERATED', 'PRINT_ATTEMPTED', 'DISPATCHED')),
          objectType TEXT NOT NULL,
          objectId TEXT NOT NULL,
          occurredAt TEXT NOT NULL,
          source TEXT NOT NULL,
          changes TEXT,
          description TEXT
        );
        INSERT INTO auditLogs_migrated
          (id, eventType, objectType, objectId, occurredAt, source, changes, description)
          SELECT id, eventType, objectType, objectId, occurredAt, source, changes, description FROM auditLogs;
        DROP TABLE auditLogs;
        ALTER TABLE auditLogs_migrated RENAME TO auditLogs;
        COMMIT;
      `);
    }
    const auditColumns = this.database.prepare("PRAGMA table_info(auditLogs)").all() as { name: string }[];
    for (const name of ["operatorId", "operatorName"]) {
      if (!auditColumns.some(column => column.name === name)) {
        this.database.exec(`ALTER TABLE auditLogs ADD COLUMN ${name} TEXT`);
      }
    }
    const containerTypeColumns = this.database.prepare("PRAGMA table_info(containerTypes)").all() as { name: string }[];
    if (!containerTypeColumns.some((column) => column.name === "compatibleMailGroups")) {
      this.database.exec("ALTER TABLE containerTypes ADD COLUMN compatibleMailGroups TEXT NOT NULL DEFAULT '[]'");
    }
    if (!containerTypeColumns.some((column) => column.name === "compatibleMailTypes")) {
      this.database.exec("ALTER TABLE containerTypes ADD COLUMN compatibleMailTypes TEXT NOT NULL DEFAULT '[]'");
    }
    const shipmentColumns = this.database.prepare("PRAGMA table_info(shipments)").all() as { name: string }[];
    if (!shipmentColumns.some((column) => column.name === "actualGrossWeightGrams")) {
      this.database.exec("ALTER TABLE shipments ADD COLUMN actualGrossWeightGrams INTEGER CHECK (actualGrossWeightGrams >= 0)");
    }
    if (!shipmentColumns.some((column) => column.name === "submitterGrossWeightGrams")) {
      this.database.exec("ALTER TABLE shipments ADD COLUMN submitterGrossWeightGrams INTEGER CHECK (submitterGrossWeightGrams >= 0)");
    }
    this.operators = new OperatorStore(this.database);
    this.initializeClassificationReferences();
  }

  private initializeClassificationReferences(): void {
    const ranksExist = this.database.prepare("SELECT 1 FROM mail_ranks LIMIT 1");
    if (ranksExist.get()) return;

    this.database.exec("BEGIN IMMEDIATE");
    try {
      if (ranksExist.get()) {
        this.database.exec("COMMIT");
        return;
      }
      const addRank = this.database.prepare("INSERT INTO mail_ranks (code, name, allowedMailTypes) VALUES (?, ?, ?)");
      for (const rank of mailRanks) addRank.run(rank.code, rank.name, rank.allowedMailTypes);

      const addCategory = this.database.prepare(`INSERT INTO container_categories
        (code, name, attachmentGroup, rule, priority) VALUES (?, ?, ?, ?, ?)`);
      for (const category of containerCategories) {
        addCategory.run(category.code, category.name, category.attachmentGroup, category.rule, category.priority);
      }

      const addAttachmentType = this.database.prepare(`INSERT INTO container_attachment_types
        (code, name, sourceGroup, rule, priority) VALUES (?, ?, ?, ?, ?)`);
      for (const attachmentType of attachmentTypes) {
        addAttachmentType.run(attachmentType.code, attachmentType.name, attachmentType.sourceGroup, attachmentType.rule, attachmentType.priority);
      }

      const addCompatibility = this.database.prepare(`INSERT INTO container_compatibility
        (categoryCode, containerType, allowed, sourceOrder) VALUES (?, ?, ?, ?)`);
      for (const item of containerCompatibility) {
        addCompatibility.run(item.categoryCode, item.containerType, Number(item.allowed), item.sourceOrder);
      }
      this.database.exec("COMMIT");
    } catch (error) {
      this.database.exec("ROLLBACK");
      throw error;
    }
  }

  private rows<T>(table: string): T[] {
    return this.database.prepare(`SELECT * FROM "${table}"`).all() as unknown as T[];
  }

  searchHistory(query: string) {
    return this.database.prepare(`SELECT id, objectId, objectType, eventType, occurredAt, description
      FROM auditLogs
      WHERE instr(objectId, ?) OR instr(COALESCE(description, ''), ?) OR instr(occurredAt, ?)
      ORDER BY occurredAt DESC, id DESC LIMIT 200`).all(query, query, query);
  }

  hasTestData(): boolean {
    const row = this.database.prepare(
      "SELECT EXISTS(SELECT 1 FROM shipments WHERE sourceSystem IN ('DEMO', 'C2_DEMO', 'WORKBOOK_DEMO')) AS present",
    ).get() as { present: number };
    return row.present === 1;
  }

  getReferenceData() {
    const ranks = this.database.prepare(`SELECT code, name, allowedMailTypes
      FROM mail_ranks ORDER BY CAST(code AS INTEGER)`).all();
    const categories = this.database.prepare(`SELECT code, name, attachmentGroup, rule, priority
      FROM container_categories ORDER BY priority`).all();
    const attachmentTypes = this.database.prepare(`SELECT code, name, sourceGroup, rule, priority
      FROM container_attachment_types ORDER BY priority`).all();
    const compatibility = this.database.prepare(`SELECT cc.categoryCode, c.name AS categoryName,
      cc.containerType, cc.allowed, cc.sourceOrder
      FROM container_compatibility cc JOIN container_categories c ON c.code = cc.categoryCode
      ORDER BY cc.sourceOrder, cc.containerType`).all().map((row) => ({
      ...row,
      allowed: row.allowed === 1,
    }));
    return {
      mailRanks: ranks,
      containerCategories: categories,
      attachmentTypes,
      containerCompatibility: compatibility,
    };
  }

  appendAuditLog(log: AuditLog): void {
    this.database.prepare(`INSERT INTO auditLogs
      (id, eventType, objectType, objectId, occurredAt, source, changes, description, operatorId, operatorName)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(log.id, log.eventType, log.objectType, log.objectId, log.occurredAt, log.source, log.changes, log.description, log.operatorId ?? null, log.operatorName ?? null);
  }

  read(): DatabaseSnapshot {
    const snapshot: DatabaseSnapshot = {
      shipments: this.rows("shipments"),
      operations: this.rows("shipmentOperations"),
      routingPlans: this.rows<Row>("routingPlans").map((row) => ({
        ...row,
        isActive: row.isActive === 1,
      })) as unknown as DatabaseSnapshot["routingPlans"],
      containers: this.rows("containers"),
      containerTypes: this.rows<Row>("containerTypes").map((row) => ({
        ...row,
        compatibleMailGroups: JSON.parse(String(row.compatibleMailGroups ?? "[]")) as string[],
        compatibleMailTypes: JSON.parse(String(row.compatibleMailTypes ?? "[]")) as string[],
      })) as unknown as DatabaseSnapshot["containerTypes"],
      containerModels: this.rows("containerModels"),
      containerItems: this.rows("containerItems"),
      documents: this.rows("documents"),
      documentContainers: this.rows("documentContainers"),
      printJobs: this.rows("printJobs"),
      dispatches: this.rows("dispatches"),
      auditLogs: this.rows("auditLogs"),
    };
    return snapshot;
  }

  write(snapshot: DatabaseSnapshot, seedReferences?: (db: DatabaseSync) => void): void {
    this.database.exec("BEGIN IMMEDIATE");
    try {
      this.database.exec(`
        DELETE FROM dispatches;
        DELETE FROM printJobs;
        DELETE FROM documentContainers;
        DELETE FROM documents;
        DELETE FROM containerItems;
        DELETE FROM shipmentOperations;
        DELETE FROM auditLogs;
        DELETE FROM shipments;
        DELETE FROM containers;
        DELETE FROM containerModels;
        DELETE FROM containerTypes;
        DELETE FROM routingPlans;
      `);

      this.insertMany("routingPlans",
        "id, originOffice, classification, mailType, category, rank, dispatchMethod, destinationCountryCode, destinationIndexFrom, destinationIndexTo, containerDirectionId, invoiceDirectionId, isActive, createdAt, updatedAt",
        snapshot.routingPlans.map((item) => [item.id, item.originOffice, item.classification, item.mailType, item.category, item.rank, item.dispatchMethod, item.destinationCountryCode, item.destinationIndexFrom, item.destinationIndexTo, item.containerDirectionId, item.invoiceDirectionId, Number(item.isActive), item.createdAt, item.updatedAt]));
      this.insertMany("containerTypes", "id, name, compatibleMailGroups, compatibleMailTypes, createdAt, updatedAt",
        snapshot.containerTypes.map((item) => [
          item.id,
          item.name,
          JSON.stringify(item.compatibleMailGroups),
          JSON.stringify(item.compatibleMailTypes),
          item.createdAt,
          item.updatedAt,
        ]));
      this.insertMany("containerModels", "id, containerTypeId, name, tareWeightGrams, maxWeightGrams, createdAt, updatedAt",
        snapshot.containerModels.map((item) => [item.id, item.containerTypeId, item.name, item.tareWeightGrams, item.maxWeightGrams, item.createdAt, item.updatedAt]));
      this.insertMany("containers",
        "id, barcode, originOffice, directionId, containerTypeId, containerModelId, status, tareWeightGrams, contentsWeightGrams, grossWeightGrams, containerNumber, sealNumber, createdAt, closedAt, updatedAt",
        snapshot.containers.map((item) => [item.id, item.barcode, item.originOffice, item.directionId, item.containerTypeId, item.containerModelId, "OPEN", item.tareWeightGrams, item.contentsWeightGrams, item.grossWeightGrams, item.containerNumber, item.sealNumber, item.createdAt, item.closedAt, item.updatedAt]));
      this.insertMany("shipments",
        "id, barcode, originOffice, sourceSystem, processingType, mailType, mailGroup, classification, category, rank, dispatchMethod, weightGrams, actualGrossWeightGrams, submitterGrossWeightGrams, destinationIndex, destinationCountryCode, returnReason, storageExpiryDate, eligibilityStatus, status, containerDirectionId, invoiceDirectionId, activeContainerId, createdAt, updatedAt",
        snapshot.shipments.map((item) => [item.id, item.barcode, item.originOffice, item.sourceSystem, item.processingType, item.mailType, item.mailGroup, item.classification, item.category, item.rank, item.dispatchMethod, item.weightGrams, item.actualGrossWeightGrams ?? null, item.submitterGrossWeightGrams ?? null, item.destinationIndex, item.destinationCountryCode, item.returnReason, item.storageExpiryDate, item.eligibilityStatus, item.status, item.containerDirectionId, item.invoiceDirectionId, item.activeContainerId, item.createdAt, item.updatedAt]));
      this.insertMany("shipmentOperations",
        "id, shipmentId, operationCode, operationName, operationDate, reason, source, createdAt",
        snapshot.operations.map((item) => [item.id, item.shipmentId, item.operationCode, item.operationName, item.operationDate, item.reason, item.source, item.createdAt]));
      this.insertMany("containerItems",
        "id, containerId, shipmentId, childContainerId, addedAt, removedAt, operatorId, source",
        snapshot.containerItems.map((item) => [item.id, item.containerId, item.shipmentId, item.childContainerId, item.addedAt, item.removedAt, item.operatorId, item.source]));
      const updateContainerStatus = this.database.prepare("UPDATE containers SET status = ? WHERE id = ?");
      for (const container of snapshot.containers) {
        updateContainerStatus.run(container.status, container.id);
      }
      this.insertDocumentData(snapshot);

      seedReferences?.(this.database);
      this.database.exec("COMMIT");
    } catch (error) {
      this.database.exec("ROLLBACK");
      throw error;
    }
  }

  writeDocuments(snapshot: DatabaseSnapshot): void {
    this.database.exec("BEGIN IMMEDIATE");
    try {
      this.database.exec("DELETE FROM dispatches; DELETE FROM printJobs; DELETE FROM documentContainers; DELETE FROM documents; DELETE FROM auditLogs;");
      const updateContainerStatus = this.database.prepare("UPDATE containers SET status = ? WHERE id = ?");
      for (const container of snapshot.containers) {
        updateContainerStatus.run(container.status, container.id);
      }
      this.insertDocumentData(snapshot);
      this.database.exec("COMMIT");
    } catch (error) {
      this.database.exec("ROLLBACK");
      throw error;
    }
  }

  private insertDocumentData(snapshot: DatabaseSnapshot): void {
    this.insertMany("documents",
      "id, documentType, documentNumber, version, status, containerId, batchId, generatedAt, content, createdAt",
      snapshot.documents.map((item) => [item.id, item.documentType, item.documentNumber, item.version, item.status, item.containerId, item.batchId, item.generatedAt, item.content, item.createdAt]));
    this.insertMany("documentContainers", "documentId, containerId",
      snapshot.documentContainers.map((item) => [item.documentId, item.containerId]));
    this.insertMany("printJobs",
      "id, documentId, attemptNumber, attemptedAt, result, errorMessage, operatorId, createdAt",
      snapshot.printJobs.map((item) => [item.id, item.documentId, item.attemptNumber, item.attemptedAt, item.result, item.errorMessage, item.operatorId, item.createdAt]));
    this.insertMany("dispatches",
      "id, documentId, batchId, operatorId, dispatchedAt, createdAt",
      snapshot.dispatches.map((item) => [item.id, item.documentId, item.batchId, item.operatorId, item.dispatchedAt, item.createdAt]));
    this.insertMany("auditLogs",
      "id, eventType, objectType, objectId, occurredAt, source, changes, description, operatorId, operatorName",
      snapshot.auditLogs.map((item) => [item.id, item.eventType, item.objectType, item.objectId, item.occurredAt, item.source, item.changes, item.description, item.operatorId ?? null, item.operatorName ?? null]));
  }

  private insertMany(table: string, columns: string, rows: (string | number | null)[][]): void {
    if (rows.length === 0) return;
    const placeholders = columns.split(",").map(() => "?").join(", ");
    const statement = this.database.prepare(`INSERT INTO "${table}" (${columns}) VALUES (${placeholders})`);
    for (const row of rows) statement.run(...row);
  }

  close(): void {
    this.database.close();
  }
}
