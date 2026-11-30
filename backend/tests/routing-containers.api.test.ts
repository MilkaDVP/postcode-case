import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { AddressInfo } from "node:net";

test("routing and container endpoints complete assignment and removal", async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "postcode-api-"));
  process.env.DATABASE_FILE = path.join(directory, "test.sqlite");
  process.env.SCHEMA_FILE = path.resolve(process.cwd(), "database/schema.sql");

  const [{ createApp }, { repository }] = await Promise.all([
    import("../src/app.js"),
    import("../src/repositories/repository.js"),
  ]);
  const seed = JSON.parse(
    fs.readFileSync(path.resolve(process.cwd(), "data/seed.json"), "utf8"),
  );
  repository.write(seed);
  const server = createApp().listen(0);
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${address.port}/api`;

  try {
    const routingResponse = await fetch(`${baseUrl}/routing/resolve`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ shipmentId: "shipment-003" }),
    });
    assert.equal(routingResponse.status, 200);
    const routingBody = await routingResponse.json() as {
      data: { status: string; matchedRuleIds: string[] };
    };
    assert.equal(routingBody.data.status, "AMBIGUOUS");
    assert.deepEqual(routingBody.data.matchedRuleIds, ["route-002", "route-003"]);

    const assignmentResponse = await fetch(`${baseUrl}/containers/auto-assign`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ shipmentId: "shipment-004" }),
    });
    assert.equal(assignmentResponse.status, 201);
    const assignmentBody = await assignmentResponse.json() as {
      data: { item: { id: string }; created: boolean; container: { itemCount: number; grossWeightGrams: number } };
    };
    assert.equal(assignmentBody.data.created, false);
    assert.equal(assignmentBody.data.container.itemCount, 2);
    assert.equal(assignmentBody.data.container.grossWeightGrams, 635);

    const removalResponse = await fetch(
      `${baseUrl}/containers/container-001/items/${assignmentBody.data.item.id}`,
      { method: "DELETE" },
    );
    assert.equal(removalResponse.status, 200);
    const containerResponse = await fetch(`${baseUrl}/containers/container-001`);
    const containerBody = await containerResponse.json() as {
      data: {
        itemCount: number;
        grossWeightGrams: number;
        containerType: { compatibleMailGroups: string[] } | null;
        containerModel: { tareWeightGrams: number; maxWeightGrams: number } | null;
      };
    };
    assert.equal(containerBody.data.itemCount, 1);
    assert.equal(containerBody.data.grossWeightGrams, 385);
    assert.ok(containerBody.data.containerType);
    assert.ok(containerBody.data.containerModel);
    assert.equal(containerBody.data.containerModel.maxWeightGrams, 10000);

    const snapshot = repository.read();
    const closedContainer = snapshot.containers.find((item) => item.id === "container-001")!;
    closedContainer.status = "OPEN";
    closedContainer.closedAt = null;
    repository.write(snapshot);
    const database = new DatabaseSync(process.env.DATABASE_FILE!);
    try {
      database.prepare("UPDATE containers SET status='CLOSED', closedAt=? WHERE id=?")
        .run("2026-11-28T13:00:00.000Z", "container-001");
    } finally {
      database.close();
    }

    const generationResponse = await fetch(`${baseUrl}/documents/generate`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ documentType: "CONTAINER_LABEL", containerId: "container-001" }),
    });
    assert.equal(generationResponse.status, 200);
    const generated = await generationResponse.json() as { data: { id: string } };
    const documentResponse = await fetch(`${baseUrl}/documents/${generated.data.id}`);
    const documentBody = await documentResponse.json() as { data: { containerIds: string[] } };
    assert.deepEqual(documentBody.data.containerIds, ["container-001"]);
    const documentsResponse = await fetch(`${baseUrl}/documents`);
    const documentsBody = await documentsResponse.json() as {
      data: Array<{ id: string; containerIds: string[] }>;
    };
    assert.deepEqual(
      documentsBody.data.find((item) => item.id === generated.data.id)?.containerIds,
      ["container-001"],
    );
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => error ? reject(error) : resolve()));
    repository.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
