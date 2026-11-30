import { latestContainerLabel, latestPrintSucceeded } from "../modules/dispatch/dispatchBatch.js";
import { attributeAudit } from "../modules/audit/attributeAudit.js";
import type { Document, DocumentDetails } from "@postcode/contracts";
import type { DatabaseSnapshot } from "../repositories/database.types.js";
import { Router } from "express";
import { z } from "zod";
import { repository } from "../repositories/repository.js";
import { AppError } from "../shared/errors/AppError.js";
import { generateDocument, refreshDocuments, registerPrint } from "../modules/documents/manageDocuments.js";
export const documentsRouter = Router();
const id = z.string().trim().min(1);
const generation = z.discriminatedUnion("documentType", [
  z.object({documentType:z.literal("CONTAINER_LABEL"),containerId:id}).strict(),
  z.object({documentType:z.literal("FORM_23A"),batchId:id,containerIds:z.array(id).min(1)}).strict(),
]);
const print = z.object({result:z.enum(["SUCCESS","ERROR"]),errorMessage:id.nullable().optional(),operatorId:id.nullable().optional()}).strict();
function snapshot() {
  const data=repository.read();
  if(refreshDocuments(data)) repository.writeDocuments(data);
  return data;
}
function documentDetails(data: DatabaseSnapshot, doc: Document): DocumentDetails {
  const containerIds = data.documentContainers
    .filter(item => item.documentId === doc.id)
    .map(item => item.containerId);
  return {
    ...doc, containerIds,
    pendingLabels: containerIds.flatMap(containerId => {
      const label = latestContainerLabel(data, containerId);
      if (label?.status === "PRINTED" && latestPrintSucceeded(data, label.id)) return [];
      const barcode = data.containers.find(container => container.id === containerId)?.barcode ?? containerId;
      return [{ containerId, barcode, documentId: label?.id ?? null }];
    }),
    dispatched: data.containers.some(container =>
      container.status === "DISPATCHED" && (container.id === doc.containerId || containerIds.includes(container.id))),
  };
}

documentsRouter.post("/generate",(req,res)=>{
  const parsed=generation.safeParse(req.body);
  if(!parsed.success) throw new AppError("VALIDATION_ERROR","Некорректные параметры документа",422,parsed.error.issues);
  const data=snapshot();
  const auditStart = data.auditLogs.length;
  const doc=generateDocument(data,parsed.data);
  attributeAudit(data.auditLogs, auditStart, res.locals.operator);
  repository.writeDocuments(data);
  res.json({success:true,data:doc});
});
documentsRouter.get("/",(req,res)=>{
  const data=snapshot();
  const docs=data.documents.filter(d=>
    (!req.query.documentType || d.documentType===req.query.documentType) &&
    (!req.query.batchId || d.batchId===req.query.batchId) &&
    (!req.query.status || d.status===req.query.status) &&
    (!req.query.containerId || data.documentContainers.some(x=>x.documentId===d.id&&x.containerId===req.query.containerId)) &&
    (!req.query.documentNumber || d.documentNumber===req.query.documentNumber));
  res.json({success:true,data:docs.map(doc => documentDetails(data, doc))});
});
documentsRouter.get("/:id",(req,res)=>{
  const data=snapshot();
  const doc=data.documents.find(d=>d.id===req.params.id);
  if(!doc) throw new AppError("DOCUMENT_NOT_FOUND","Документ не найден",404);
  res.json({success:true,data:documentDetails(data, doc)});
});
documentsRouter.get("/:id/print-attempts",(req,res)=>{
  const data=snapshot();
  if(!data.documents.some(d=>d.id===req.params.id)) throw new AppError("DOCUMENT_NOT_FOUND","Документ не найден",404);
  res.json({success:true,data:data.printJobs.filter(j=>j.documentId===req.params.id).sort((a,b)=>a.attemptNumber-b.attemptNumber).map(job => ({ ...job,
    operatorName: repository.operators.getOperatorName(job.operatorId),
  }))});
});
documentsRouter.post("/:id/print-attempts",(req,res)=>{
  const parsed=print.safeParse(req.body);
  if(!parsed.success) throw new AppError("VALIDATION_ERROR","Некорректный результат печати",422,parsed.error.issues);
  const data=snapshot();
  const auditStart = data.auditLogs.length;
  const result=registerPrint(data, req.params.id!, { ...parsed.data, operatorId: res.locals.operator.id });
  attributeAudit(data.auditLogs, auditStart, res.locals.operator);
  repository.writeDocuments(data);
  res.status(201).json({success:true,data:result});
});
