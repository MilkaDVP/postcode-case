import { registerOperator } from "./authClient.js";
import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import type { DatabaseSnapshot } from "../src/repositories/database.types.js";

test("B8 APIs search linked entities, preserve history, and dispatch a batch", async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "postcode-b8-api-"));
  process.env.DATABASE_FILE = path.join(directory, "test.sqlite");
  process.env.SCHEMA_FILE = path.resolve(process.cwd(), "database/schema.sql");

  const [{ createApp }, { repository }] = await Promise.all([
    import("../src/app.js"),
    import("../src/repositories/repository.js"),
  ]);
  const seed = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), "data/seed.json"), "utf8")) as DatabaseSnapshot;
  seed.documents = [];
  seed.documentContainers = [];
  seed.printJobs = [];
  seed.dispatches = [];
  const container = seed.containers.find((item) => item.id === "container-001")!;
  container.status = "CLOSED";
  container.closedAt = "2026-11-28T12:00:00.000Z";
  container.containerNumber = "000017";
  container.sealNumber = "001943";
  repository.write(seed);

  const server = createApp().listen(0);
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${address.port}/api`;
  const operator = await registerOperator(baseUrl, "api-user", "Тестовый оператор");
  const fetch = operator.fetch;
  const post = (url: string, body: unknown) => fetch(`${baseUrl}${url}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

  try {
    const referencesResponse = await fetch(`${baseUrl}/references`);
    const references = await referencesResponse.json() as {
      data: { mailRanks: unknown[]; containerCategories: unknown[]; attachmentTypes: unknown[]; containerCompatibility: unknown[] };
    };
    assert.equal(referencesResponse.status, 200);
    assert.equal(references.data.mailRanks.length, 8);
    assert.equal(references.data.containerCategories.length, 9);
    assert.equal(references.data.attachmentTypes.length, 10);
    assert.equal(references.data.containerCompatibility.length, 81);

    const labelResponse = await post("/documents/generate", {
      documentType: "CONTAINER_LABEL",
      containerId: container.id,
    });
    assert.equal(labelResponse.status, 200);
    const label = (await labelResponse.json() as { data: { id: string } }).data;
    assert.equal((await post(`/documents/${label.id}/print-attempts`, { result: "SUCCESS" })).status, 201);

    const printer = await registerOperator(baseUrl, "printer", "Тестовый печатник");
    const invoiceResponse = await post("/documents/generate", {
      documentType: "FORM_23A",
      batchId: "api-batch-001",
      containerIds: [container.id],
    });
    assert.equal(invoiceResponse.status, 200);
    const invoice = (await invoiceResponse.json() as { data: { id: string; documentNumber: string } }).data;
    const printed = await printer.fetch(`${baseUrl}/documents/${invoice.id}/print-attempts`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ result: "SUCCESS", operatorId: operator.operator.id }),
    });
    assert.equal(printed.status, 201);
    assert.equal((await printed.json()).data.printJob.operatorId, printer.operator.id);
    const job = await fetch(`${baseUrl}/documents/${invoice.id}/print-attempts`);
    assert.equal((await job.json()).data[0].operatorName, printer.operator.name);

    const dispatchResponse = await post("/dispatch", { documentId: invoice.id, operatorId: "operator-api" });
    assert.equal(dispatchResponse.status, 201);
    const dispatched = await dispatchResponse.json() as { data: { batchId: string; containerIds: string[]; operatorId: string } };
    assert.equal(dispatched.data.operatorId, operator.operator.id);
    assert.equal(dispatched.data.batchId, "api-batch-001");
    assert.deepEqual(dispatched.data.containerIds, [container.id]);
    assert.equal((await post("/dispatch", { documentId: invoice.id })).status, 409);

    for (const id of [invoice.id, label.id]) {
      const details = await fetch(`${baseUrl}/documents/${id}`);
      assert.equal((await details.json()).data.dispatched, true);
    }

    const searchResponse = await fetch(`${baseUrl}/search?barcode=80001234567890`);
    assert.equal(searchResponse.status, 200);
    const search = await searchResponse.json() as {
      data: {
        shipments: { items: Array<{ status: string; documents: unknown[]; events: unknown[] }> };
        containers: { items: Array<{ id: string; printAttempts: unknown[] }> };
        documents: { items: Array<{ documentNumber: string; containerIds: string[]; printAttempts: unknown[] }> };
      };
    };
    assert.equal(search.data.shipments.items[0]?.status, "DISPATCHED");
    assert.ok(search.data.shipments.items[0]?.documents.length);
    assert.ok(search.data.shipments.items[0]?.events.length);
    assert.equal(search.data.containers.items[0]?.id, container.id);
    assert.ok(search.data.containers.items[0]?.printAttempts.length);
    assert.ok(search.data.documents.items[0]?.containerIds.includes(container.id));
    assert.ok(search.data.documents.items[0]?.printAttempts.length);

    const byContainer = await fetch(`${baseUrl}/search?containerId=${container.id}&status=DISPATCHED`);
    const containerSearch = await byContainer.json() as {
      data: { containers: { total: number }; documents: { total: number } };
    };
    assert.equal(containerSearch.data.containers.total, 1);
    assert.equal(containerSearch.data.documents.total, 0);

    const containerDetailsResponse = await fetch(`${baseUrl}/search?containerId=${container.id}`);
    const containerDetails = await containerDetailsResponse.json() as {
      data: { documents: { total: number } };
    };
    assert.equal(containerDetails.data.documents.total, 2);

    const byDocument = await fetch(`${baseUrl}/search?documentNumber=${encodeURIComponent(invoice.documentNumber!)}`);
    const documentSearch = await byDocument.json() as {
      data: { documents: { total: number }; containers: { total: number } };
    };
    assert.equal(documentSearch.data.documents.total, 1);
    assert.equal(documentSearch.data.containers.total, 1);

    const directionSearchResponse = await fetch(`${baseUrl}/search?directionId=DEMO-DIRECTION-01`);
    const directionSearch = await directionSearchResponse.json() as {
      data: { shipments: { total: number }; containers: { total: number } };
    };
    assert.ok(directionSearch.data.shipments.total > 0);
    assert.equal(directionSearch.data.containers.total, 1);

    const today = new Date().toISOString().slice(0, 10);
    const dateSearchResponse = await fetch(
      `${baseUrl}/search?documentNumber=${encodeURIComponent(invoice.documentNumber!)}&dateFrom=${today}&dateTo=${today}`,
    );
    const dateSearch = await dateSearchResponse.json() as {
      data: { documents: { total: number } };
    };
    assert.equal(dateSearch.data.documents.total, 1);
    assert.equal((await fetch(`${baseUrl}/search?dateFrom=2026-02-31`)).status, 422);

    const historyResponse = await fetch(`${baseUrl}/history?eventType=DISPATCHED&objectType=SHIPMENT`);
    const history = await historyResponse.json() as { data: Array<{ objectId: string }> };
    assert.ok(history.data.some((event) => event.objectId === "shipment-001"));
    assert.equal((await fetch(`${baseUrl}/history?dateFrom=2026-02-31`)).status, 422);

    const byEventDate = await fetch(`${baseUrl}/history?q=${today}&eventType=DISPATCHED`);
    assert.equal(byEventDate.status, 200);
    const datedEvents = (await byEventDate.json()).data as Array<{ occurredAt: string; objectId: string }>;
    assert.ok(datedEvents.some((event) => event.objectId === "shipment-001"));
    assert.ok(datedEvents.every((event) => event.occurredAt.startsWith(today)));

    const patchResponse = await fetch(`${baseUrl}/shipments/shipment-001`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ weightGrams: 100 }),
    });
    assert.equal(patchResponse.status, 409);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => error ? reject(error) : resolve()));
    repository.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
