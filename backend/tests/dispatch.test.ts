import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import { dispatchBatch } from "../src/modules/dispatch/dispatchBatch.js";
import { generateDocument, registerPrint } from "../src/modules/documents/manageDocuments.js";
import { removeContainerItem } from "../src/modules/containers/manageContainers.js";
import { AppError } from "../src/shared/errors/AppError.js";
import type { DatabaseSnapshot } from "../src/repositories/database.types.js";

const seed = JSON.parse(fs.readFileSync("data/seed.json", "utf8")) as DatabaseSnapshot;

function readyBatch() {
  const data = structuredClone(seed);
  data.documents = [];
  data.documentContainers = [];
  data.printJobs = [];
  data.dispatches = [];
  const container = data.containers.find((item) => item.id === "container-001")!;
  container.status = "CLOSED";
  container.closedAt = "2026-11-28T12:00:00.000Z";
  container.containerNumber = "000017";
  container.sealNumber = "001943";
  const label = generateDocument(data, { documentType: "CONTAINER_LABEL", containerId: container.id });
  registerPrint(data, label.id, { result: "SUCCESS" });
  const invoice = generateDocument(data, {
    documentType: "FORM_23A",
    batchId: "batch-ready-1",
    containerIds: [container.id],
  });
  registerPrint(data, invoice.id, { result: "SUCCESS" });
  return { data, container, invoice };
}

function expectAppError(action: () => unknown, code: string): void {
  assert.throws(action, (error: unknown) =>
    error instanceof AppError && error.code === code);
}

test("dispatch requires current printed documents and freezes its batch", () => {
  const { data, container, invoice } = readyBatch();
  const dispatch = dispatchBatch(data, invoice.id, "operator-1", "2026-11-28T13:00:00.000Z");

  assert.equal(dispatch.batchId, "batch-ready-1");
  assert.equal(container.status, "DISPATCHED");
  assert.equal(data.shipments.find((item) => item.id === "shipment-001")?.status, "DISPATCHED");
  assert.equal(data.dispatches.length, 1);
  assert.ok(data.auditLogs.some((event) => event.objectType === "BATCH" && event.objectId === dispatch.batchId));
  expectAppError(() => dispatchBatch(data, invoice.id), "BATCH_ALREADY_DISPATCHED");
  expectAppError(
    () => removeContainerItem(data, container.id, data.containerItems[0]!.id),
    "CONTAINER_NOT_OPEN",
  );
});

test("dispatch rejects an unprinted invoice and stale documents", () => {
  const unprinted = readyBatch();
  const invoiceAttempt = unprinted.data.printJobs.find((job) => job.documentId === unprinted.invoice.id)!;
  unprinted.data.printJobs = unprinted.data.printJobs.filter((job) => job.id !== invoiceAttempt.id);
  unprinted.invoice.status = "GENERATED";
  expectAppError(() => dispatchBatch(unprinted.data, unprinted.invoice.id), "INVOICE_NOT_PRINTED");

  const stale = readyBatch();
  stale.container.sealNumber = "CHANGED-AFTER-PRINT";
  expectAppError(() => dispatchBatch(stale.data, stale.invoice.id), "INVOICE_NOT_PRINTED");
  assert.equal(stale.invoice.status, "SUPERSEDED");
});

test("sqlite preserves dispatched containers, memberships, and dispatch records", async () => {
  const { SqliteRepository } = await import("../src/repositories/sqliteRepository.js");
  const { mkdtempSync, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const directory = mkdtempSync(join(tmpdir(), "postcode-dispatch-"));
  const repository = new SqliteRepository(join(directory, "test.sqlite"), "database/schema.sql");
  try {
    const { data, container, invoice } = readyBatch();
    repository.write(data);
    const loaded = repository.read();
    const dispatch = dispatchBatch(loaded, invoice.id, null, "2026-11-28T13:00:00.000Z");
    repository.write(loaded);
    const saved = repository.read();
    assert.equal(saved.dispatches[0]?.id, dispatch.id);
    assert.equal(saved.containers.find((item) => item.id === container.id)?.status, "DISPATCHED");
    assert.ok(saved.containerItems.some((item) => item.containerId === container.id && item.removedAt === null));
  } finally {
    repository.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test("sqlite migrates existing audit constraints without losing history", async () => {
  const { SqliteRepository } = await import("../src/repositories/sqliteRepository.js");
  const { DatabaseSync } = await import("node:sqlite");
  const { mkdtempSync, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const directory = mkdtempSync(join(tmpdir(), "postcode-audit-migration-"));
  const file = join(directory, "test.sqlite");
  const legacy = new DatabaseSync(file);
  legacy.exec(`CREATE TABLE auditLogs (
    id TEXT PRIMARY KEY NOT NULL,
    eventType TEXT NOT NULL CHECK (eventType IN ('CREATED', 'UPDATED', 'STATUS_CHANGED', 'DOCUMENT_GENERATED', 'PRINT_ATTEMPTED', 'DISPATCHED')),
    objectType TEXT NOT NULL,
    objectId TEXT NOT NULL,
    occurredAt TEXT NOT NULL,
    source TEXT NOT NULL,
    changes TEXT,
    description TEXT
  )`);
  legacy.prepare(`INSERT INTO auditLogs
    (id, eventType, objectType, objectId, occurredAt, source, changes, description)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
    .run("legacy-event", "CREATED", "SHIPMENT", "shipment-001", "2026-11-27T00:00:00.000Z", "API", null, "Legacy");
  legacy.close();

  const repository = new SqliteRepository(file, "database/schema.sql");
  try {
    repository.appendAuditLog({
      id: "new-search-event",
      eventType: "SEARCHED",
      objectType: "SEARCH",
      objectId: "shipment-001",
      occurredAt: "2026-11-28T00:00:00.000Z",
      source: "API",
      changes: null,
      description: "Search",
    });
    const history = repository.read().auditLogs;
    assert.equal(history.length, 2);
    assert.ok(history.some((event) => event.id === "legacy-event"));
    assert.ok(history.some((event) => event.id === "new-search-event"));
  } finally {
    repository.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
