import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { createApp } from "../src/app.js";
import { SqliteRepository } from "../src/repositories/sqliteRepository.js";
import type { DatabaseSnapshot } from "../src/repositories/database.types.js";

test("health endpoint returns success", async () => {
  const app = createApp();
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert(address && typeof address !== "string");

  const response = await fetch(`http://127.0.0.1:${address.port}/api/health`);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.success, true);
  await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
});

test("seed is reproducible", () => {
  const seedPath = path.resolve(process.cwd(), "data/seed.json");
  const seed = JSON.parse(fs.readFileSync(seedPath, "utf8"));
  assert.ok(Array.isArray(seed.shipments));
  assert.ok(seed.shipments.length >= 3);
  assert.equal(new Set(seed.shipments.map((item: { barcode: string }) => item.barcode)).size, seed.shipments.length);
  assert.equal(seed.containers.length, 1);
  assert.equal(seed.containerItems.filter((item: { removedAt: string | null }) => item.removedAt === null).length, 1);
  assert.equal(seed.routingPlans.length, 3);
  assert.equal(seed.printJobs.filter((job: { result: string }) => job.result === "ERROR").length, 1);
});

test("SQLite schema enforces foreign keys and single active shipment assignment", () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "postcode-"));
  const repository = new SqliteRepository(
    path.join(directory, "test.sqlite"),
    path.resolve(process.cwd(), "database/schema.sql"),
  );
  try {
    const seed = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), "data/seed.json"), "utf8")) as DatabaseSnapshot;
    repository.write(seed);
    const invalid = structuredClone(seed);
    invalid.containerItems.push({
      ...invalid.containerItems[0]!,
      id: "item-duplicate",
    });
    assert.throws(() => repository.write(invalid), /UNIQUE constraint failed: containerItems\.shipmentId/);
    assert.equal(repository.read().containerItems.length, 1);

    const orphaned = structuredClone(seed);
    orphaned.operations[0]!.shipmentId = "missing-shipment";
    assert.throws(() => repository.write(orphaned), /FOREIGN KEY constraint failed/);
    assert.equal(repository.read().operations.length, seed.operations.length);

    const overCapacity = structuredClone(seed);
    overCapacity.containers[0]!.contentsWeightGrams = 9800;
    overCapacity.containers[0]!.grossWeightGrams = 10100;
    assert.throws(() => repository.write(overCapacity), /CONTAINER_MODEL_WEIGHT_CONSTRAINT/);
    assert.equal(repository.read().containers[0]!.grossWeightGrams, 385);
  } finally {
    repository.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
