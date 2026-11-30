import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import type { DatabaseSnapshot } from "../src/repositories/database.types.js";
import { generateDocument, refreshDocuments, registerPrint } from "../src/modules/documents/manageDocuments.js";
import { AppError } from "../src/shared/errors/AppError.js";
function fixture() {
  const data=JSON.parse(fs.readFileSync("data/seed.json","utf8")) as DatabaseSnapshot;
  data.documents=[];data.documentContainers=[];data.printJobs=[];
  const c=data.containers.find(c=>c.id==="container-001")!;
  c.status="CLOSED";c.closedAt="2026-11-28T12:00:00Z";c.barcode="9900000000000001";
  return {data,c};
}
const request={documentType:"CONTAINER_LABEL",containerId:"container-001"} as const;
test("label is idempotent, print failure and retry are recorded",()=>{
  const {data,c}=fixture();
  const doc=generateDocument(data,request);
  assert.equal(generateDocument(data,request).id,doc.id);
  registerPrint(data,doc.id,{result:"ERROR",errorMessage:"Нет бумаги"});
  assert.equal(doc.status,"PRINT_ERROR");assert.equal(c.status,"DOCUMENTED");
  const result=registerPrint(data,doc.id,{result:"SUCCESS"});
  assert.equal(result.printJob.attemptNumber,2);assert.equal(doc.status,"PRINTED");
  assert.equal(data.printJobs.length,2);
});
test("changed seal supersedes label and creates next version",()=>{
  const {data,c}=fixture();const first=generateDocument(data,request);
  c.sealNumber="NEW";assert.equal(refreshDocuments(data),true);
  assert.equal(first.status,"SUPERSEDED");
  assert.throws(()=>registerPrint(data,first.id,{result:"SUCCESS"}),(e:unknown)=>e instanceof AppError&&e.code==="DOCUMENT_NOT_PRINTABLE");
  const next=generateDocument(data,request);assert.equal(next.version,2);assert.equal(next.documentNumber,first.documentNumber);
});
test("invoice includes selected container and correct totals",()=>{
  const {data,c}=fixture();
  const doc=generateDocument(data,{documentType:"FORM_23A",batchId:"batch-1",containerIds:[c.id]});
  const body=JSON.parse(doc.content!);
  assert.equal(body.containers.length,1);assert.equal(body.grossGrams,c.grossWeightGrams);
  assert.equal(data.documentContainers[0]!.containerId,c.id);
  assert.equal(body.totalContainerCount,1);
  assert.equal(body.openShipments,null);
  assert.ok(body.classificationDiagnostics.length > 0);
  c.status="DISPATCHED";c.sealNumber="CHANGED";
  assert.throws(()=>generateDocument(data,{documentType:"FORM_23A",batchId:"batch-1",containerIds:[c.id]}),(e:unknown)=>e instanceof AppError&&e.code==="BATCH_DISPATCHED");
});
test("invoice categorizes supported simple, EMS, and first-class containers",()=>{
  const {data,c}=fixture();
  const type=data.containerTypes.find(item=>item.id===c.containerTypeId)!;
  type.name="Контейнер";
  const shipment=data.shipments.find(item=>item.id==="shipment-001")!;
  shipment.category="Простое";
  shipment.mailType="Письмо";
  shipment.rank=null;
  let doc=generateDocument(data,{documentType:"FORM_23A",batchId:"class-simple",containerIds:[c.id]});
  let body=JSON.parse(doc.content!);
  assert.equal(body.columns.find((item:{code:string})=>item.code==="SIMPLE").count,1);
  assert.equal(body.classificationDiagnostics.length,0);

  shipment.mailType="Отправление EMS";
  data.documents=[];data.documentContainers=[];
  doc=generateDocument(data,{documentType:"FORM_23A",batchId:"class-ems",containerIds:[c.id]});
  body=JSON.parse(doc.content!);
  assert.equal(body.columns.find((item:{code:string})=>item.code==="EMS").count,1);
  assert.equal(body.columns.find((item:{code:string})=>item.code==="RPO_GROUP").count,0);

  shipment.mailType="Письмо 1 класса";
  data.documents=[];data.documentContainers=[];
  doc=generateDocument(data,{documentType:"FORM_23A",batchId:"class-first",containerIds:[c.id]});
  body=JSON.parse(doc.content!);
  assert.equal(body.columns.find((item:{code:string})=>item.code==="FIRST_CLASS").count,1);
});
test("invoice mail-item gross mass prefers actual then submitter and prints zero as empty",()=>{
  const {data,c}=fixture();
  const shipment=data.shipments.find(s=>s.id==="shipment-001")!;
  shipment.actualGrossWeightGrams=1200;
  shipment.submitterGrossWeightGrams=3400;
  let doc=generateDocument(data,{documentType:"FORM_23A",batchId:"weight-actual",containerIds:[c.id]});
  let body=JSON.parse(doc.content!);
  assert.equal(body.mailItems[0].grossWeightGrams,1200);

  const actual=data.shipments.find(s=>s.id==="shipment-001")!;
  actual.actualGrossWeightGrams=0;
  actual.submitterGrossWeightGrams=3400;
  data.documents=[];data.documentContainers=[];
  doc=generateDocument(data,{documentType:"FORM_23A",batchId:"weight-submitter",containerIds:[c.id]});
  body=JSON.parse(doc.content!);
  assert.equal(body.mailItems[0].grossWeightGrams,3400);

  actual.actualGrossWeightGrams=null;
  actual.submitterGrossWeightGrams=0;
  data.documents=[];data.documentContainers=[];
  doc=generateDocument(data,{documentType:"FORM_23A",batchId:"weight-zero",containerIds:[c.id]});
  body=JSON.parse(doc.content!);
  assert.equal(body.mailItems[0].grossWeightGrams,0);
});
test("open containers and missing error reasons are rejected",()=>{
  const {data,c}=fixture();c.status="OPEN";
  assert.throws(()=>generateDocument(data,request),(e:unknown)=>e instanceof AppError&&e.code==="CONTAINER_NOT_CLOSED");
  c.status="CLOSED";const doc=generateDocument(data,request);
  assert.throws(()=>registerPrint(data,doc.id,{result:"ERROR"}),(e:unknown)=>e instanceof AppError&&e.code==="PRINT_ERROR_REQUIRED");
});

test("generation freezes data and repeated print is blocked after dispatch",()=>{
  const {data,c}=fixture();
  const label=generateDocument(data,request);
  assert.equal(c.status,"DOCUMENTED");
  c.status="DISPATCHED";
  assert.throws(()=>generateDocument(data,request),(e:unknown)=>e instanceof AppError&&e.code==="BATCH_DISPATCHED");
  assert.throws(()=>registerPrint(data,label.id,{result:"SUCCESS"}),(e:unknown)=>e instanceof AppError&&e.code==="BATCH_DISPATCHED");
});

test("invalid source state supersedes the document",()=>{
  const {data,c}=fixture();
  const label=generateDocument(data,request);
  c.status="OPEN";
  assert.equal(refreshDocuments(data),true);
  assert.equal(label.status,"SUPERSEDED");
});

test("document writes preserve closed SQLite containers with active contents", async () => {
  const { SqliteRepository } = await import("../src/repositories/sqliteRepository.js");
  const { DatabaseSync } = await import("node:sqlite");
  const { mkdtempSync, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const directory = mkdtempSync(join(tmpdir(), "postcode-doc-"));
  const file = join(directory, "test.sqlite");
  const repo = new SqliteRepository(file, "database/schema.sql");
  try {
    const { data, c } = fixture();
    c.status = "OPEN";
    data.shipments.find((item) => item.id === "shipment-001")!.actualGrossWeightGrams = 1234;
    data.shipments.find((item) => item.id === "shipment-001")!.submitterGrossWeightGrams = 5678;
    repo.write(data);
    const sql = new DatabaseSync(file);
    try { sql.prepare("UPDATE containers SET status='CLOSED' WHERE id=?").run(c.id); }
    finally { sql.close(); }
    const snapshot = repo.read();
    assert.equal(snapshot.shipments.find((item) => item.id === "shipment-001")?.actualGrossWeightGrams, 1234);
    assert.equal(snapshot.shipments.find((item) => item.id === "shipment-001")?.submitterGrossWeightGrams, 5678);
    const document = generateDocument(snapshot, request);
    registerPrint(snapshot, document.id, { result: "SUCCESS" });
    repo.writeDocuments(snapshot);
    const saved = repo.read();
    assert.equal(saved.documents[0]?.status, "PRINTED");
    assert.equal(saved.containers[0]?.status, "DOCUMENTED");
    assert.deepEqual(saved.containerItems, snapshot.containerItems);
    assert.ok(repo.searchHistory(document.id).length > 0);
  } finally { repo.close(); rmSync(directory, { recursive: true, force: true }); }
});
