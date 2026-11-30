import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import path from "node:path";
import { resolveShipmentRouting, saveShipmentRouting } from "../src/modules/routing/resolveRouting.js";
import type { DatabaseSnapshot } from "../src/repositories/database.types.js";

const seed = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), "data/seed.json"), "utf8"),
) as DatabaseSnapshot;

test("routing resolves a single rule and keeps both directions", () => {
  const shipment = structuredClone(seed.shipments.find((item) => item.id === "shipment-004")!);
  const result = resolveShipmentRouting(shipment, shipment.originOffice, seed.routingPlans);

  assert.equal(result.status, "RESOLVED");
  assert.equal(result.ruleId, "route-001");
  assert.equal(result.containerDirectionId, "DEMO-DIRECTION-01");
  assert.equal(result.invoiceDirectionId, "DEMO-INVOICE-01");
});

test("routing reports all matching rules instead of choosing arbitrarily", () => {
  const shipment = structuredClone(seed.shipments.find((item) => item.id === "shipment-003")!);
  const result = resolveShipmentRouting(shipment, shipment.originOffice, seed.routingPlans);

  assert.equal(result.status, "AMBIGUOUS");
  assert.deepEqual(result.matchedRuleIds, ["route-002", "route-003"]);
  assert.equal(result.containerDirectionId, undefined);
});

test("routing reports no match when the office or destination range does not match", () => {
  const shipment = structuredClone(seed.shipments.find((item) => item.id === "shipment-004")!);
  const wrongOffice = resolveShipmentRouting(shipment, "999999", seed.routingPlans);
  const wrongDestination = resolveShipmentRouting(
    { ...shipment, destinationIndex: "200000" },
    shipment.originOffice,
    seed.routingPlans,
  );

  assert.equal(wrongOffice.status, "NOT_FOUND");
  assert.equal(wrongDestination.status, "NOT_FOUND");
});

test("routing refresh clears stale directions when no rule matches", () => {
  const data = structuredClone(seed);
  const shipment = data.shipments.find((item) => item.id === "shipment-004")!;
  shipment.containerDirectionId = "OLD-DIRECTION";
  shipment.invoiceDirectionId = "OLD-INVOICE";
  shipment.destinationIndex = "200000";

  const result = saveShipmentRouting(shipment, shipment.originOffice, data);
  assert.equal(result.status, "NOT_FOUND");
  assert.equal(shipment.containerDirectionId, null);
  assert.equal(shipment.invoiceDirectionId, null);
});

test("demo routes cover return and expired storage while preserving the no-route example", () => {
  for (const id of ["c2-row-2", "c2-row-4", "c2-row-256"]) {
    const shipment = seed.shipments.find(item => item.id === id)!;
    const result = resolveShipmentRouting(shipment, shipment.originOffice, seed.routingPlans);
    assert.equal(result.status, "RESOLVED", id);
    assert.equal(result.containerDirectionId, "DEMO-114000-OUT", id);
  }
  const unresolved = seed.shipments.find(item => item.id === "c2-row-18")!;
  assert.equal(resolveShipmentRouting(unresolved, unresolved.originOffice, seed.routingPlans).status, "NOT_FOUND");
});
