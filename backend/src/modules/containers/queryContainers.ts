import { compatibilityFor, containerCompatibility } from "../references/referenceData.js";
import type { ContainerDetails } from "@postcode/contracts";
import type { DatabaseSnapshot } from "../../repositories/database.types.js";
import { classifyContainer } from "../documents/containerClassification.js";

export function getContainerDetails(data: DatabaseSnapshot, containerId: string): ContainerDetails | undefined {
  const container = data.containers.find((item) => item.id === containerId);
  if (!container) return undefined;
  const items = data.containerItems
    .filter((item) => item.containerId === containerId && item.removedAt === null)
    .map((item) => ({
      ...item,
      shipment: item.shipmentId === null
        ? null
        : data.shipments.find((shipment) => shipment.id === item.shipmentId) ?? null,
      childContainer: item.childContainerId === null
        ? null
        : data.containers.find((child) => child.id === item.childContainerId) ?? null,
    }));
  const shipments = items.flatMap((item) => item.shipment ? [item.shipment] : []);
  const type = data.containerTypes.find((item) => item.id === container.containerTypeId) ?? null;
  const classification = type
    ? classifyContainer(type.name, shipments)
    : { category: null, attachmentType: null, markings: [], diagnostic: "Тип ёмкости не найден." };
  return {
    ...container,
    items,
    itemCount: items.length,
    containerType: type,
    containerModel: data.containerModels.find((item) => item.id === container.containerModelId) ?? null,
    category: classification.category,
    attachmentType: classification.attachmentType,
    markings: classification.markings,
    classificationDiagnostic: classification.diagnostic,
    classificationBlocksClosing: type !== null
      && containerCompatibility.some(entry => entry.containerType === type.name)
      && (!classification.category || compatibilityFor(classification.category, type.name) !== true),
  };
}

export function getContainerDocuments(data: DatabaseSnapshot, containerId: string) {
  const documentIds = new Set(data.documentContainers
    .filter((item) => item.containerId === containerId)
    .map((item) => item.documentId));
  const labelIds = new Set(data.documents
    .filter((item) => item.documentType === "CONTAINER_LABEL" && item.containerId === containerId)
    .map((item) => item.id));
  return data.documents.filter((document) => documentIds.has(document.id) || labelIds.has(document.id));
}
