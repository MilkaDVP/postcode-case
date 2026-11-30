import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import path from "node:path";
import { checkShipmentEligibility } from "../src/routes/shipments.js";
import type { DatabaseSnapshot } from "../src/repositories/database.types.js";

const seed = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), "data/seed.json"), "utf8"),
) as DatabaseSnapshot;

test("eligibility marks already assigned shipment as blocked", () => {
  const shipment = structuredClone(seed.shipments[0]!);
  const result = checkShipmentEligibility(shipment, seed);

  assert.equal(result.status, "BLOCKED");
  assert.equal(result.eligible, false);
  assert.ok(result.issues.some((issue) => issue.code === "ALREADY_ASSIGNED"));
});

test("eligibility marks missing return reason and last operation for review", () => {
  const shipment = structuredClone(seed.shipments[1]!);
  const result = checkShipmentEligibility(shipment, seed);

  assert.equal(result.status, "NEEDS_REVIEW");
  assert.ok(result.issues.some((issue) => issue.code === "MISSING_LAST_OPERATION"));
});

test("eligibility marks forwarding shipment eligible", () => {
  const shipment = structuredClone(seed.shipments[2]!);
  const result = checkShipmentEligibility(shipment, seed);

  assert.equal(result.status, "ELIGIBLE");
  assert.equal(result.eligible, true);
});

test("acceptance requires confirmed expiry even with a recorded operation", () => {
  const shipment = { ...seed.shipments[0]!, activeContainerId: null };
  const result = checkShipmentEligibility(shipment, seed);
  assert.equal(result.status, "NEEDS_REVIEW");
  assert.ok(result.issues.some((issue) => issue.code === "MISSING_STORAGE_EXPIRY"));
});

test("unknown type and category both block eligibility", () => {
  const shipment = { ...seed.shipments[2]!, mailType: "???", category: "???" };
  const result = checkShipmentEligibility(shipment, seed);
  assert.equal(result.status, "BLOCKED");
  assert.deepEqual(result.issues.map((issue) => issue.code), ["UNKNOWN_MAIL_TYPE", "UNKNOWN_CATEGORY"]);
});

test("unknown latest operation requires review", () => {
  const data = structuredClone(seed);
  const shipment = { ...data.shipments.find((item) => item.id === "shipment-004")! };
  const operation = data.operations.find((item) => item.shipmentId === shipment.id)!;
  operation.operationCode = "UNRECOGNIZED";

  const result = checkShipmentEligibility(shipment, data);
  assert.equal(result.status, "NEEDS_REVIEW");
  assert.ok(result.issues.some((issue) => issue.code === "UNKNOWN_LAST_OPERATION"));
});

test("return requires a trusted operation with the same configured ground", () => {
  const data = structuredClone(seed);
  const shipment = { ...data.shipments.find((item) => item.id === "c2-row-2")! };
  const operation = data.operations.find((item) => item.shipmentId === shipment.id)!;
  assert.equal(checkShipmentEligibility(shipment, data).status, "ELIGIBLE");
  for (const reason of [null, "Другая причина"]) {
    operation.reason = reason;
    const result = checkShipmentEligibility(shipment, data);
    assert.equal(result.status, "NEEDS_REVIEW");
    assert.ok(result.issues.some(issue => issue.code === "RETURN_GROUND_UNCONFIRMED"));
  }
  operation.reason = shipment.returnReason;
  operation.source = "WORKBOOK_DEMO";
  assert.equal(checkShipmentEligibility(shipment, data).status, "NEEDS_REVIEW");
});

test("forwarding without current destination details requires review", () => {
  const data = structuredClone(seed);
  const shipment = { ...data.shipments.find((item) => item.id === "shipment-004")!, destinationIndex: null };

  const result = checkShipmentEligibility(shipment, data);
  assert.equal(result.status, "NEEDS_REVIEW");
  assert.ok(result.issues.some((issue) => issue.code === "MISSING_FORWARDING_DESTINATION"));
});

test("C2 acceptance scenarios on the reference date", (context) => {
  context.mock.timers.enable({ apis: ["Date"], now: Date.UTC(2026, 10, 28) });
  for (const [id, expected] of [
    ["c2-row-256", "ELIGIBLE"],
    ["c2-row-257", "NEEDS_REVIEW"],
    ["c2-row-258", "NEEDS_REVIEW"],
  ]) {
    const shipment = seed.shipments.find((item) => item.id === id);
    assert.ok(shipment);
    assert.equal(checkShipmentEligibility(shipment, seed).status, expected);
  }
});
