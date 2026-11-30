import { randomUUID, randomInt } from "node:crypto";
import type { DatabaseSnapshot } from "../../repositories/database.types.js";
import type { Document, PrintJob } from "./document.types.js";
import type { RegisterPrintAttemptRequest } from "../printing/print.types.js";
import { AppError } from "../../shared/errors/AppError.js";
import { classifyContainer, graphForContainer, invoiceColumns } from "./containerClassification.js";
import { russianNumberWords } from "./russianNumberWords.js";

export type GenerateRequest =
  | { documentType: "CONTAINER_LABEL"; containerId: string }
  | { documentType: "FORM_23A"; batchId: string; containerIds: string[] };

function fail(code: string, message: string, status = 409): never {
  throw new AppError(code, message, status);
}
function number(data: DatabaseSnapshot): string {
  let value: string;
  do { value = "99" + randomInt(10000000, 100000000) + randomInt(100000, 1000000); }
  while (data.documents.some(d => d.documentNumber === value));
  return value;
}
function containerData(data: DatabaseSnapshot, id: string) {
  const c = data.containers.find(c => c.id === id);
  if (!c) return fail("CONTAINER_NOT_FOUND", "Ёмкость не найдена", 404);
  if (!["CLOSED", "DOCUMENTED", "DISPATCHED"].includes(c.status))
    return fail("CONTAINER_NOT_CLOSED", "Закройте ёмкость");
  const items = data.containerItems.filter(i => i.containerId === id && i.removedAt === null);
  if (!items.length) return fail("EMPTY_CONTAINER", "Ёмкость пуста");
  // Nested containers are not supported by this prototype's document contract.
  if (items.some(i => i.childContainerId !== null))
    return fail("NESTED_CONTAINER_UNSUPPORTED", "Вложенные ёмкости не поддерживаются", 422);
  const shipments = items.map(i => {
    const s = data.shipments.find(s => s.id === i.shipmentId);
    if (!s) return fail("SHIPMENT_NOT_FOUND", "Вложение не найдено", 404);
    return { id: s.id, barcode: s.barcode, mailType: s.mailType, category: s.category,
      rank: s.rank, classification: s.classification, destinationIndex: s.destinationIndex,
      weightGrams: s.weightGrams, actualGrossWeightGrams: s.actualGrossWeightGrams ?? null,
      submitterGrossWeightGrams: s.submitterGrossWeightGrams ?? null,
      invoiceDirectionId: s.invoiceDirectionId, dispatchMethod: s.dispatchMethod };
  }).sort((a,b) => a.id.localeCompare(b.id));
  const model = data.containerModels.find(m => m.id === c.containerModelId);
  const type = data.containerTypes.find(t => t.id === c.containerTypeId);
  if (!model || !type || !c.closedAt || !c.barcode || c.grossWeightGrams !== c.tareWeightGrams + shipments.reduce((sum,s)=>sum+s.weightGrams,0))
    return fail("INVALID_CONTAINER_DATA", "Проверьте реквизиты и массу ёмкости", 422);
  const classification = classifyContainer(type.name, shipments);
  return { id: c.id, barcode: c.barcode, office: c.originOffice, destination: c.directionId,
    destinationIndex: shipments[0]?.destinationIndex ?? null,
    category: classification.category ?? "Категория не определена",
    marking: classification.markings.join(", "),
    attachmentType: classification.attachmentType,
    markings: classification.markings,
    classificationDiagnostic: classification.diagnostic,
    classification,
    contents: [...new Set(shipments.map(s=>s.mailType))].sort().join(", "),
    model: model.name, type: type.name, containerNumber: c.containerNumber, seal: c.sealNumber,
    grossGrams: c.grossWeightGrams, netGrams: c.contentsWeightGrams,
    formedAt: c.closedAt, shipments };
}
function payload(data: DatabaseSnapshot, request: GenerateRequest, generatedAt: string) {
  if (request.documentType === "CONTAINER_LABEL") return containerData(data, request.containerId);
  const ids = [...new Set(request.containerIds)].sort();
  if (!ids.length || ids.length !== request.containerIds.length)
    return fail("INVALID_BATCH", "Выберите неповторяющиеся ёмкости", 422);
  const rows = ids.map(id=>containerData(data,id));
  const first = rows[0]!;
  const shipments = rows.flatMap(r=>r.shipments);
  const directions = new Set(shipments.map(s=>s.invoiceDirectionId));
  const methods = new Set(shipments.map(s=>s.dispatchMethod));
  if (rows.some(r=>r.office !== first.office) || directions.size !== 1 || directions.has(null) || methods.size !== 1)
    return fail("INCOMPATIBLE_BATCH", "Ёмкости должны иметь общий ОПС, направление накладной и способ пересылки");
  const classifiedRows = rows.map((row) => ({
    ...row,
    graph: graphForContainer(row.classification, row.type),
    description: row.contents,
  }));
  const columns = invoiceColumns.map((column) => {
    const members = classifiedRows.filter((row) => row.graph === column.code);
    return {
      ...column,
      count: members.length,
      weightGrams: members.reduce((total, row) =>
        total + (column.code === "RPO_GROUP" ? row.netGrams : row.grossGrams), 0),
    };
  });
  const diagnostics = classifiedRows
    .filter((row) => row.classificationDiagnostic)
    .map((row) => ({ containerId: row.id, barcode: row.barcode, reason: row.classificationDiagnostic }));
  const rpoGroups = classifiedRows.filter((row) => row.graph === "RPO_GROUP");
  const totalGrossGrams = rows.reduce((sum,r)=>sum+r.grossGrams,0);
  return { origin:first.office, destination:shipments[0]!.invoiceDirectionId, dispatch:"",
    generatedAt,
    containers:classifiedRows,
    columns,
    classificationDiagnostics:diagnostics,
    openShipments:null,
    openShipmentCountSupported:false,
    totalContainerCount:rows.length,
    totalGrossGrams,
    totalContainerCountWords:russianNumberWords(rows.length,"feminine"),
    totalShipmentCountWords:russianNumberWords(shipments.length),
    rpoGroupCount:rpoGroups.length,
    rpoGroupNetGrams:rpoGroups.reduce((sum,row)=>sum+row.netGrams,0),
    mailItems:shipments.map(s=>({
      barcode:s.barcode,
      grossWeightGrams:s.actualGrossWeightGrams && s.actualGrossWeightGrams > 0
        ? s.actualGrossWeightGrams
        : s.submitterGrossWeightGrams && s.submitterGrossWeightGrams > 0
          ? s.submitterGrossWeightGrams
          : 0,
    })),
    marks:[], relatedDocuments:[],
    shipmentCount:shipments.length, shipmentCountWords:russianNumberWords(shipments.length),
    grossGrams:totalGrossGrams };
}
function requestFor(data: DatabaseSnapshot, doc: Document): GenerateRequest {
  return doc.documentType === "CONTAINER_LABEL"
    ? { documentType:doc.documentType, containerId:doc.containerId! }
    : { documentType:doc.documentType, batchId:doc.batchId!, containerIds:data.documentContainers.filter(x=>x.documentId===doc.id).map(x=>x.containerId) };
}
function audit(data: DatabaseSnapshot, doc: Document, eventType: "DOCUMENT_GENERATED"|"PRINT_ATTEMPTED"|"STATUS_CHANGED", changes: unknown, now: string) {
  data.auditLogs.push({id:randomUUID(),eventType,objectType:"DOCUMENT",objectId:doc.id,occurredAt:now,source:"BACKEND",changes:JSON.stringify(changes),description:null});
}
function frozen(data: DatabaseSnapshot, ids: string[]) {
  return data.containers.some(c=>ids.includes(c.id)&&c.status==="DISPATCHED");
}
export function refreshDocuments(data: DatabaseSnapshot, now = new Date().toISOString()): boolean {
  let changed = false;
  for (const doc of data.documents) {
    if (doc.status==="SUPERSEDED" || !doc.content) continue;
    const req = requestFor(data,doc);
    const ids = req.documentType==="CONTAINER_LABEL"?[req.containerId]:req.containerIds;
    if (frozen(data,ids)) continue;
    let current: string | null = null;
    try { current = JSON.stringify(payload(data,req,doc.generatedAt)); }
    catch(e) {
      if (!(e instanceof AppError)) throw e;
      current = null;
    }
    if (current === null || current !== doc.content) {
      doc.status="SUPERSEDED"; changed=true;
      audit(data,doc,"STATUS_CHANGED",{status:doc.status},now);
    }
  }
  return changed;
}
export function generateDocument(data: DatabaseSnapshot, req: GenerateRequest, now = new Date().toISOString()): Document {
  const ids = req.documentType==="CONTAINER_LABEL"?[req.containerId]:req.containerIds;
  refreshDocuments(data, now);
  const content = JSON.stringify(payload(data,req,now));
  if (frozen(data, ids)) return fail("BATCH_DISPATCHED","Партия уже передана");
  const versions = data.documents.filter(d=>d.documentType===req.documentType &&
    (req.documentType==="CONTAINER_LABEL"?d.containerId===req.containerId:d.batchId===req.batchId));
  const latest = versions.sort((a,b)=>b.version-a.version)[0];
  const oldIds = latest ? (latest.containerId ? [latest.containerId] : data.documentContainers.filter(x=>x.documentId===latest.id).map(x=>x.containerId)) : [];
  if (frozen(data,[...ids,...oldIds])) return fail("BATCH_DISPATCHED","Партия уже передана");
  if (latest && latest.status!=="SUPERSEDED" && latest.content===content) return latest;
  if (req.documentType==="FORM_23A" && data.documents.some(d=>d.documentType==="FORM_23A" && d.batchId!==req.batchId && d.status!=="SUPERSEDED" && data.documentContainers.some(x=>x.documentId===d.id && ids.includes(x.containerId))))
    return fail("CONTAINER_ALREADY_DOCUMENTED","Ёмкость уже включена в другую накладную");
  for (const d of versions) if(d.status!=="SUPERSEDED") {d.status="SUPERSEDED";audit(data,d,"STATUS_CHANGED",{status:d.status},now);}
  const doc: Document = {id:randomUUID(),documentType:req.documentType,documentNumber:latest?.documentNumber??number(data),version:(latest?.version??0)+1,status:"GENERATED",containerId:req.documentType==="CONTAINER_LABEL"?req.containerId:null,batchId:req.documentType==="FORM_23A"?req.batchId:null,generatedAt:now,content,createdAt:now};
  data.documents.push(doc);
  for(const id of ids) {
    data.documentContainers.push({documentId:doc.id,containerId:id});
    const container = data.containers.find(c=>c.id===id);
    if (container && (container.status==="CLOSED")) container.status="DOCUMENTED";
  }
  audit(data,doc,"DOCUMENT_GENERATED",{version:doc.version},now);
  return doc;
}
export function registerPrint(data: DatabaseSnapshot,id:string,req:RegisterPrintAttemptRequest,now=new Date().toISOString()) {
  const doc=data.documents.find(d=>d.id===id);
  refreshDocuments(data, now);
  if(!doc) return fail("DOCUMENT_NOT_FOUND","Документ не найден",404);
  if(doc.status==="SUPERSEDED" || doc.status==="NOT_CREATED") return fail("DOCUMENT_NOT_PRINTABLE","Документ устарел или не сформирован");
  const relatedIds = doc.documentType==="CONTAINER_LABEL"
    ? (doc.containerId ? [doc.containerId] : [])
    : data.documentContainers.filter(item=>item.documentId===doc.id).map(item=>item.containerId);
  if(frozen(data,relatedIds)) return fail("BATCH_DISPATCHED","Переданный документ нельзя корректировать или печатать");
  if(req.result==="ERROR" && !req.errorMessage?.trim()) return fail("PRINT_ERROR_REQUIRED","Укажите причину ошибки",422);
  if(req.result==="SUCCESS" && req.errorMessage) return fail("INVALID_PRINT_RESULT","Успешная печать не должна содержать ошибку",422);
  const job:PrintJob={id:randomUUID(),documentId:id,attemptNumber:1+Math.max(0,...data.printJobs.filter(j=>j.documentId===id).map(j=>j.attemptNumber)),attemptedAt:now,result:req.result,errorMessage:req.errorMessage??null,operatorId:req.operatorId??null,createdAt:now};
  data.printJobs.push(job);
  doc.status=req.result==="SUCCESS"?"PRINTED":"PRINT_ERROR";
  audit(data,doc,"PRINT_ATTEMPTED",job,now);
  return {document:doc,printJob:job};
}
