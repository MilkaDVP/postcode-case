import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { DatabaseSnapshot } from "./database.types.js";

type Row = Record<string, string | number | null>;

export class SqliteRepository {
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
    const containerTypeColumns = this.database.prepare("PRAGMA table_info(containerTypes)").all() as { name: string }[];
    if (!containerTypeColumns.some((column) => column.name === "compatibleMailGroups")) {
      this.database.exec("ALTER TABLE containerTypes ADD COLUMN compatibleMailGroups TEXT NOT NULL DEFAULT '[]'");
    }
    if (!containerTypeColumns.some((column) => column.name === "compatibleMailTypes")) {
      this.database.exec("ALTER TABLE containerTypes ADD COLUMN compatibleMailTypes TEXT NOT NULL DEFAULT '[]'");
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
      auditLogs: this.rows("auditLogs"),
    };
    return snapshot;
  }

  write(snapshot: DatabaseSnapshot, seedReferences?: (db: DatabaseSync) => void): void {
    this.database.exec("BEGIN IMMEDIATE");
    try {
      this.database.exec(`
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
        snapshot.containers.map((item) => [item.id, item.barcode, item.originOffice, item.directionId, item.containerTypeId, item.containerModelId, item.status, item.tareWeightGrams, item.contentsWeightGrams, item.grossWeightGrams, item.containerNumber, item.sealNumber, item.createdAt, item.closedAt, item.updatedAt]));
      this.insertMany("shipments",
        "id, barcode, originOffice, sourceSystem, processingType, mailType, mailGroup, classification, category, rank, dispatchMethod, weightGrams, destinationIndex, destinationCountryCode, returnReason, storageExpiryDate, eligibilityStatus, status, containerDirectionId, invoiceDirectionId, activeContainerId, createdAt, updatedAt",
        snapshot.shipments.map((item) => [item.id, item.barcode, item.originOffice, item.sourceSystem, item.processingType, item.mailType, item.mailGroup, item.classification, item.category, item.rank, item.dispatchMethod, item.weightGrams, item.destinationIndex, item.destinationCountryCode, item.returnReason, item.storageExpiryDate, item.eligibilityStatus, item.status, item.containerDirectionId, item.invoiceDirectionId, item.activeContainerId, item.createdAt, item.updatedAt]));
      this.insertMany("shipmentOperations",
        "id, shipmentId, operationCode, operationName, operationDate, reason, source, createdAt",
        snapshot.operations.map((item) => [item.id, item.shipmentId, item.operationCode, item.operationName, item.operationDate, item.reason, item.source, item.createdAt]));
      this.insertMany("containerItems",
        "id, containerId, shipmentId, childContainerId, addedAt, removedAt, operatorId, source",
        snapshot.containerItems.map((item) => [item.id, item.containerId, item.shipmentId, item.childContainerId, item.addedAt, item.removedAt, item.operatorId, item.source]));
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
      this.database.exec("DELETE FROM printJobs; DELETE FROM documentContainers; DELETE FROM documents; DELETE FROM auditLogs;");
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
    this.insertMany("auditLogs",
      "id, eventType, objectType, objectId, occurredAt, source, changes, description",
      snapshot.auditLogs.map((item) => [item.id, item.eventType, item.objectType, item.objectId, item.occurredAt, item.source, item.changes, item.description]));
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
