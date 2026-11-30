import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import path from "node:path";
import { addShipmentToContainer, autoAssignShipment, closeContainer, createContainer, removeContainerItem, updateContainer } from "../src/modules/containers/manageContainers.js";
import { AppError } from "../src/shared/errors/AppError.js";
import type { DatabaseSnapshot } from "../src/repositories/database.types.js";

const seed = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), "data/seed.json"), "utf8"),
) as DatabaseSnapshot;

function expectAppError(action: () => unknown, code: string): void {
  assert.throws(action, (error: unknown) =>
    error instanceof AppError && error.code === code);
}

test("automatic assignment reuses a compatible open container and recalculates its weights", () => {
  const data = structuredClone(seed);
  const result = autoAssignShipment(data, "shipment-004", "operator-1", "2026-11-28T12:00:00.000Z");
  const shipment = data.shipments.find((item) => item.id === "shipment-004")!;

  assert.equal(result.created, false);
  assert.equal(result.container.id, "container-001");
  assert.equal(result.container.contentsWeightGrams, 335);
  assert.equal(result.container.grossWeightGrams, 635);
  assert.equal(shipment.activeContainerId, result.container.id);
  assert.equal(shipment.containerDirectionId, "DEMO-DIRECTION-01");
  assert.equal(shipment.invoiceDirectionId, "DEMO-INVOICE-01");
});

test("automatic assignment creates a new container if the open one has no remaining capacity", () => {
  const data = structuredClone(seed);
  data.shipments.find((item) => item.id === "shipment-001")!.weightGrams = 9700;
  data.containers[0]!.contentsWeightGrams = 9700;
  data.containers[0]!.grossWeightGrams = 10000;

  const result = autoAssignShipment(data, "shipment-004", null, "2026-11-28T12:00:00.000Z");

  assert.equal(result.created, true);
  assert.notEqual(result.container.id, "container-001");
  assert.equal(result.container.contentsWeightGrams, 250);
  assert.equal(result.container.grossWeightGrams, 550);
});

test("automatic assignment blocks duplicate, ambiguous, and incompatible shipments", () => {
  const data = structuredClone(seed);
  expectAppError(() => autoAssignShipment(data, "shipment-001"), "SHIPMENT_ALREADY_ASSIGNED");
  expectAppError(() => autoAssignShipment(data, "shipment-003"), "ROUTE_AMBIGUOUS");

  const activeMembership = structuredClone(seed);
  activeMembership.shipments.find((item) => item.id === "shipment-001")!.activeContainerId = null;
  expectAppError(() => autoAssignShipment(activeMembership, "shipment-001"), "SHIPMENT_ALREADY_ASSIGNED");

  const incompatible = structuredClone(seed);
  incompatible.containerTypes[0]!.compatibleMailGroups = ["EMS"];
  expectAppError(() => autoAssignShipment(incompatible, "shipment-004"), "NO_COMPATIBLE_CONTAINER");
});

test("automatic assignment skips tare types incompatible with the resulting category", () => {
  const data = structuredClone(seed);
  const shipment = data.shipments.find(item => item.id === "c2-row-2")!;
  const existing = autoAssignShipment(data, shipment.id).container;
  removeContainerItem(data, existing.id, data.containerItems.find(item => item.shipmentId === shipment.id)!.id);
  data.containerTypes.find(item => item.id === existing.containerTypeId)!.name = "Мешок М";

  expectAppError(() => autoAssignShipment(data, shipment.id), "NO_COMPATIBLE_CONTAINER");
  assert.equal(shipment.activeContainerId, null);
});

test("manual container creation, adding, and removal keep assignment and weights consistent", () => {
  const data = structuredClone(seed);
  const container = createContainer(data, {
    originOffice: "620000",
    directionId: "DEMO-DIRECTION-01",
    containerTypeId: "DEMO-BAG",
    containerModelId: "DEMO-BAG-SMALL",
  }, "2026-11-28T12:00:00.000Z");
  const { item } = addShipmentToContainer(data, container.id, "shipment-004", null, "2026-11-28T12:01:00.000Z");
  assert.equal(container.contentsWeightGrams, 250);

  removeContainerItem(data, container.id, item.id, "2026-11-28T12:02:00.000Z");
  assert.equal(container.contentsWeightGrams, 0);
  assert.equal(container.grossWeightGrams, 300);
  assert.equal(data.shipments.find((shipment) => shipment.id === "shipment-004")!.activeContainerId, null);
});

test("manual add enforces maximum gross weight", () => {
  const data = structuredClone(seed);
  const shipment = data.shipments.find((item) => item.id === "shipment-001")!;
  shipment.weightGrams = 9700;
  data.containers[0]!.contentsWeightGrams = 9700;
  data.containers[0]!.grossWeightGrams = 10000;

  expectAppError(
    () => addShipmentToContainer(data, "container-001", "shipment-004"),
    "CONTAINER_WEIGHT_EXCEEDED",
  );
});

test("close fixes container state and blocks empty or ineligible containers", () => {
  const data = structuredClone(seed);
  data.containers[0]!.status = "OPEN";
  data.containers[0]!.closedAt = null;
  const shipment = data.shipments.find((item) => item.id === "shipment-001")!;
  shipment.eligibilityStatus = "ELIGIBLE";
  shipment.processingType = "FORWARDING";
  data.operations.find((item) => item.shipmentId === shipment.id)!.operationCode = "FORWARDING";
  const closed = closeContainer(data, "container-001", {
    containerNumber: "000017",
    sealNumber: "001943",
  }, "2026-11-28T12:00:00.000Z");
  assert.equal(closed.status, "CLOSED");
  assert.equal(closed.closedAt, "2026-11-28T12:00:00.000Z");
  assert.equal(closed.containerNumber, "000017");
  assert.equal(closed.sealNumber, "001943");

  const empty = structuredClone(seed);
  empty.containers[0]!.status = "OPEN";
  for (const item of empty.containerItems) {
    if (item.containerId === "container-001") item.removedAt = "2026-11-28T12:00:00.000Z";
  }
  empty.containers[0]!.contentsWeightGrams = 0;
  empty.containers[0]!.grossWeightGrams = empty.containers[0]!.tareWeightGrams;
  expectAppError(() => closeContainer(empty, "container-001"), "CONTAINER_CLOSE_BLOCKED");
});

test("container details reject incompatible direction, overweight and dispatched state without changing data", () => {
  const data = structuredClone(seed);
  const shipment = data.shipments.find((item) => item.id === "shipment-001")!;
  const container = data.containers[0]!;
  const original = structuredClone(container);
  shipment.containerDirectionId = "OTHER";
  expectAppError(() => updateContainer(data, container.id, { containerModelId: "DEMO-BAG-LARGE" }), "CONTAINER_DIRECTION_MISMATCH");
  assert.deepEqual(container, original);

  shipment.containerDirectionId = container.directionId;
  shipment.weightGrams = 14900;
  expectAppError(() => updateContainer(data, container.id, { containerModelId: "DEMO-BAG-LARGE" }), "CONTAINER_WEIGHT_EXCEEDED");
  assert.deepEqual(container, original);

  container.status = "DISPATCHED";
  expectAppError(() => updateContainer(data, container.id, { sealNumber: "999" }), "CONTAINER_NOT_OPEN");
  assert.equal(container.sealNumber, original.sealNumber);
});

test("close blocks a categorized container that violates the customer's compatibility matrix", () => {
  const data = structuredClone(seed);
  const container = data.containers[0]!;
  const type = data.containerTypes.find((item) => item.id === container.containerTypeId)!;
  type.name = "Мешок М";
  container.status = "OPEN";
  container.closedAt = null;
  const shipment = data.shipments.find((item) => item.id === "shipment-001")!;
  shipment.mailType = "Мелкий пакет";
  shipment.category = "Заказное";
  shipment.rank = null;
  shipment.processingType = "ACCEPTANCE";
  shipment.storageExpiryDate = "2026-01-01T00:00:00.000Z";
  shipment.activeContainerId = container.id;
  data.operations.find((item) => item.shipmentId === shipment.id)!.operationCode = "ACCEPTED";

  assert.throws(
    () => closeContainer(data, container.id),
    (error: unknown) => error instanceof AppError
      && error.code === "CONTAINER_CLOSE_BLOCKED"
      && JSON.stringify(error.details).includes("INCOMPATIBLE_CONTAINER_CATEGORY"),
  );
});
