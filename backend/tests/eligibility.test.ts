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
