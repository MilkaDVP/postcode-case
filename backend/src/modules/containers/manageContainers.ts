import { randomUUID } from "node:crypto";
import type { DatabaseSnapshot } from "../../repositories/database.types.js";
import { AppError } from "../../shared/errors/AppError.js";
import { checkShipmentEligibility } from "../../routes/shipments.js";
import { saveShipmentRouting } from "../routing/resolveRouting.js";
import type { UpdateContainerRequest } from "@postcode/contracts";
import type { Container, ContainerItem } from "./container.types.js";
import type { Shipment } from "../shipments/shipment.types.js";
import { classifyContainer } from "../documents/containerClassification.js";
import { compatibilityFor, containerCompatibility } from "../references/referenceData.js";

export interface CreateContainerInput {
  originOffice: string;
  directionId: string;
  containerTypeId: string;
  containerModelId: string;
  barcode?: string;
}

export function assertCompatible(data: DatabaseSnapshot, containerTypeId: string, shipment: Shipment): void {
  const containerType = data.containerTypes.find((item) => item.id === containerTypeId);
  if (!containerType) {
    throw new AppError("CONTAINER_TYPE_NOT_FOUND", "Тип ёмкости не найден", 404);
  }
  const groupAllowed = containerType.compatibleMailGroups.length === 0
    || (shipment.mailGroup !== null && containerType.compatibleMailGroups.includes(shipment.mailGroup));
  const typeAllowed = containerType.compatibleMailTypes.length === 0
    || containerType.compatibleMailTypes.includes(shipment.mailType);
  if (!groupAllowed || !typeAllowed) {
    throw new AppError(
      "INCOMPATIBLE_SHIPMENT",
      `Группа или вид отправления ${shipment.barcode} несовместимы с типом ёмкости. Выберите другой вид ёмкости или измените состав.`,
      409,
      {
        containerTypeId,
        mailGroup: shipment.mailGroup,
        mailType: shipment.mailType,
        compatibleMailGroups: containerType.compatibleMailGroups,
        compatibleMailTypes: containerType.compatibleMailTypes,
      },
    );
  }
}

function assertEligibleAndRouted(data: DatabaseSnapshot, shipment: Shipment): void {
  const activeMembership = data.containerItems.some((item) =>
    item.shipmentId === shipment.id && item.removedAt === null);
  if (shipment.activeContainerId !== null || activeMembership) {
    throw new AppError("SHIPMENT_ALREADY_ASSIGNED", "Отправление уже включено в активную ёмкость", 409);
  }
  const eligibility = checkShipmentEligibility(shipment, data);
  if (eligibility.status !== "ELIGIBLE") {
    throw new AppError(
      "SHIPMENT_NOT_ELIGIBLE",
      "Отправление нельзя включить: проверка допуска не пройдена",
      409,
      eligibility,
    );
  }
  const routing = saveShipmentRouting(shipment, shipment.originOffice, data);
  if (routing.status !== "RESOLVED") {
    throw new AppError(
      routing.status === "AMBIGUOUS" ? "ROUTE_AMBIGUOUS" : "ROUTE_NOT_FOUND",
      routing.message ?? "Не удалось определить маршрут отправления",
      409,
      routing,
    );
  }
}

function contentsWeight(data: DatabaseSnapshot, containerId: string): number {
  return data.containerItems
    .filter((item) => item.containerId === containerId && item.removedAt === null)
    .reduce((total, item) => {
      if (item.shipmentId !== null) {
        return total + (data.shipments.find((shipment) => shipment.id === item.shipmentId)?.weightGrams ?? 0);
      }
      if (item.childContainerId !== null) {
        return total + (data.containers.find((container) => container.id === item.childContainerId)?.grossWeightGrams ?? 0);
      }
      return total;
    }, 0);
}

function refreshContainerWeight(container: Container, data: DatabaseSnapshot, now: string): void {
  container.contentsWeightGrams = contentsWeight(data, container.id);
  container.grossWeightGrams = container.tareWeightGrams + container.contentsWeightGrams;
  container.updatedAt = now;
}

function createContainerRecord(
  data: DatabaseSnapshot,
  input: CreateContainerInput,
  now: string,
): Container {
  if (input.barcode && data.containers.some((container) => container.barcode === input.barcode)) {
    throw new AppError("CONTAINER_BARCODE_IN_USE", "Штрихкод ёмкости уже используется", 409);
  }
  const containerType = data.containerTypes.find((item) => item.id === input.containerTypeId);
  if (!containerType) {
    throw new AppError("CONTAINER_TYPE_NOT_FOUND", "Тип ёмкости не найден", 404);
  }
  const model = data.containerModels.find((item) => item.id === input.containerModelId);
  if (!model || model.containerTypeId !== containerType.id) {
    throw new AppError("CONTAINER_MODEL_NOT_FOUND", "Модель ёмкости не найдена для указанного типа", 422);
  }

  const id = randomUUID();
  const container: Container = {
    id,
    barcode: input.barcode ?? `CNT-${id}`,
    originOffice: input.originOffice,
    directionId: input.directionId,
    containerTypeId: containerType.id,
    containerModelId: model.id,
    status: "OPEN",
    tareWeightGrams: model.tareWeightGrams,
    contentsWeightGrams: 0,
    grossWeightGrams: model.tareWeightGrams,
    containerNumber: null,
    sealNumber: null,
    createdAt: now,
    closedAt: null,
    updatedAt: now,
  };
  data.containers.push(container);
  data.auditLogs.push({
    id: randomUUID(),
    eventType: "CREATED",
    objectType: "CONTAINER",
    objectId: container.id,
    occurredAt: now,
    source: "API",
    changes: null,
    description: "Создана открытая ёмкость",
  });
  return container;
}

function addShipmentItem(
  data: DatabaseSnapshot,
  shipment: Shipment,
  container: Container,
  now: string,
  operatorId: string | null,
): ContainerItem {
  const item: ContainerItem = {
    id: randomUUID(),
    containerId: container.id,
    shipmentId: shipment.id,
    childContainerId: null,
    addedAt: now,
    removedAt: null,
    operatorId,
    source: "OPERATOR",
  };
  data.containerItems.push(item);
  shipment.activeContainerId = container.id;
  shipment.containerDirectionId = container.directionId;
  shipment.status = "ASSIGNED";
  shipment.eligibilityStatus = "ELIGIBLE";
  shipment.updatedAt = now;
  refreshContainerWeight(container, data, now);
  data.auditLogs.push({
    id: randomUUID(),
    eventType: "UPDATED",
    objectType: "CONTAINER",
    objectId: container.id,
    occurredAt: now,
    source: "API",
    changes: JSON.stringify({ addedShipmentId: shipment.id }),
    description: "Отправление включено в ёмкость",
  });
  return item;
}

export function createContainer(data: DatabaseSnapshot, input: CreateContainerInput, now = new Date().toISOString()) {
  return createContainerRecord(data, input, now);
}

export function updateContainer(
  data: DatabaseSnapshot,
  containerId: string,
  input: UpdateContainerRequest,
  now = new Date().toISOString(),
): Container {
  const container = data.containers.find((item) => item.id === containerId);
  if (!container) throw new AppError("CONTAINER_NOT_FOUND", "Ёмкость не найдена", 404);
  if (container.status !== "OPEN" && container.status !== "READY_TO_CLOSE") {
    throw new AppError("CONTAINER_NOT_OPEN", "Реквизиты можно изменить до закрытия ёмкости", 409);
  }

  const model = data.containerModels.find((item) => item.id === (input.containerModelId ?? container.containerModelId));
  const typeId = input.containerTypeId ?? container.containerTypeId;
  const type = data.containerTypes.find((item) => item.id === typeId);
  if (!type || !model || model.containerTypeId !== type.id) {
    throw new AppError("CONTAINER_MODEL_NOT_FOUND", "Выберите модель, которая относится к указанному виду ёмкости", 422);
  }

  const items = data.containerItems.filter((item) => item.removedAt === null);
  if (items.some((item) => item.childContainerId === containerId || (item.containerId === containerId && item.childContainerId))) {
    throw new AppError("NESTED_CONTAINER_UNSUPPORTED", "Выньте вложенную тару перед изменением реквизитов", 409);
  }
  for (const item of items.filter((item) => item.containerId === containerId)) {
    const shipment = data.shipments.find((candidate) => candidate.id === item.shipmentId);
    if (!shipment || shipment.activeContainerId !== containerId) {
      throw new AppError("INVALID_CONTAINER_ITEM", "Проверьте состав ёмкости", 409);
    }
    if (shipment.originOffice !== container.originOffice || shipment.containerDirectionId !== container.directionId) {
      throw new AppError("CONTAINER_DIRECTION_MISMATCH", `Направление отправления ${shipment.barcode} не совпадает с ёмкостью`, 409);
    }
    assertCompatible(data, type.id, shipment);
  }

  const contentsWeightGrams = contentsWeight(data, containerId);
  const grossWeightGrams = model.tareWeightGrams + contentsWeightGrams;
  if (grossWeightGrams > model.maxWeightGrams) {
    throw new AppError(
      "CONTAINER_WEIGHT_EXCEEDED",
      `Масса с выбранной тарой — ${grossWeightGrams} г при пределе ${model.maxWeightGrams} г. Выберите другую модель или измените состав.`,
      409,
      { grossWeightGrams, maxWeightGrams: model.maxWeightGrams },
    );
  }

  const changes = {
    containerTypeId: type.id,
    containerModelId: model.id,
    tareWeightGrams: model.tareWeightGrams,
    contentsWeightGrams,
    grossWeightGrams,
    containerNumber: input.containerNumber === undefined ? container.containerNumber : input.containerNumber,
    sealNumber: input.sealNumber === undefined ? container.sealNumber : input.sealNumber,
  };
  Object.assign(container, changes, { updatedAt: now });
  data.auditLogs.push({
    id: randomUUID(),
    eventType: "UPDATED",
    objectType: "CONTAINER",
    objectId: container.id,
    occurredAt: now,
    source: "API",
    changes: JSON.stringify(changes),
    description: "Уточнены реквизиты ёмкости",
  });
  return container;
}

export function closeContainer(
  data: DatabaseSnapshot,
  containerId: string,
  input: { containerNumber?: string; sealNumber?: string } = {},
  now = new Date().toISOString(),
): Container {
  const container = data.containers.find((item) => item.id === containerId);
  if (!container) throw new AppError("CONTAINER_NOT_FOUND", "Ёмкость не найдена", 404);
  if (container.status === "DISPATCHED") {
    throw new AppError("CONTAINER_DISPATCHED", "Переданная ёмкость закрывать повторно нельзя", 409);
  }
  if (container.status === "CLOSED" || container.status === "DOCUMENTED") {
    return container;
  }
  if (container.status !== "OPEN" && container.status !== "READY_TO_CLOSE") {
    throw new AppError("CONTAINER_NOT_OPEN", "Ёмкость нельзя закрыть в текущем состоянии", 409);
  }

  const reasons: Array<{ code: string; message: string; details?: unknown }> = [];
  const items = data.containerItems.filter((item) =>
    item.containerId === containerId && item.removedAt === null);
  if (items.length === 0) {
    reasons.push({ code: "EMPTY_CONTAINER", message: "Ёмкость пуста" });
  }

  const model = data.containerModels.find((item) => item.id === container.containerModelId);
  const grossWeightGrams = container.tareWeightGrams + contentsWeight(data, container.id);
  if (!model) {
    reasons.push({ code: "CONTAINER_MODEL_NOT_FOUND", message: "Модель ёмкости не найдена" });
  } else if (grossWeightGrams > model.maxWeightGrams) {
    reasons.push({
      code: "CONTAINER_WEIGHT_EXCEEDED",
      message: "Общая масса ёмкости превышает предельную",
      details: {
        grossWeightGrams,
        maxWeightGrams: model.maxWeightGrams,
      },
    });
  }

  const seenShipmentIds = new Set<string>();
  for (const item of items) {
    if (item.shipmentId !== null) {
      if (seenShipmentIds.has(item.shipmentId)) {
        reasons.push({ code: "DUPLICATE_SHIPMENT", message: `Отправление ${item.shipmentId} включено повторно` });
      }
      seenShipmentIds.add(item.shipmentId);

      const shipment = data.shipments.find((candidate) => candidate.id === item.shipmentId);
      if (!shipment) {
        reasons.push({ code: "SHIPMENT_NOT_FOUND", message: `Отправление ${item.shipmentId} не найдено` });
        continue;
      }
      if (shipment.activeContainerId !== container.id) {
        reasons.push({ code: "SHIPMENT_NOT_ACTIVE_IN_CONTAINER", message: `Отправление ${shipment.barcode} не связано с этой ёмкостью` });
      }
      if (shipment.originOffice !== container.originOffice || shipment.containerDirectionId !== container.directionId) {
        reasons.push({ code: "CONTAINER_DIRECTION_MISMATCH", message: `Направление отправления ${shipment.barcode} не совпадает с ёмкостью` });
      }
      try {
        const eligibility = checkShipmentEligibility({ ...shipment, activeContainerId: null }, data);
        if (eligibility.status !== "ELIGIBLE") {
          reasons.push({ code: "SHIPMENT_NOT_ELIGIBLE", message: `Отправление ${shipment.barcode} не допущено`, details: eligibility });
        }
        assertCompatible(data, container.containerTypeId, shipment);
      } catch (error) {
        if (error instanceof AppError) {
          reasons.push({ code: error.code, message: error.message, details: error.details });
        } else {
          throw error;
        }
      }
    }
  }

  const containerType = data.containerTypes.find((item) => item.id === container.containerTypeId);
  if (containerType && containerCompatibility.some((item) => item.containerType === containerType.name)) {
    const containedShipments = items.flatMap((item) => {
      if (!item.shipmentId) return [];
      const shipment = data.shipments.find((candidate) => candidate.id === item.shipmentId);
      return shipment ? [shipment] : [];
    });
    const classification = classifyContainer(containerType.name, containedShipments);
    if (!classification.category) {
      reasons.push({
        code: "CONTAINER_CATEGORY_UNDETERMINED",
        message: classification.diagnostic ?? "Не удалось определить категорию ёмкости",
      });
    } else if (compatibilityFor(classification.category, containerType.name) !== true) {
      reasons.push({
        code: "INCOMPATIBLE_CONTAINER_CATEGORY",
        message: classification.diagnostic ?? `Категория «${classification.category}» несовместима с видом ёмкости «${containerType.name}».`,
      });
    }
  }

  if (reasons.length > 0) {
    throw new AppError("CONTAINER_CLOSE_BLOCKED", "Закрытие ёмкости заблокировано", 409, reasons);
  }

  refreshContainerWeight(container, data, now);
  container.status = "CLOSED";
  container.containerNumber = input.containerNumber?.trim() || container.containerNumber;
  container.sealNumber = input.sealNumber?.trim() || container.sealNumber;
  container.closedAt = now;
  container.updatedAt = now;
  data.auditLogs.push({
    id: randomUUID(),
    eventType: "STATUS_CHANGED",
    objectType: "CONTAINER",
    objectId: container.id,
    occurredAt: now,
    source: "API",
    changes: JSON.stringify({ status: "CLOSED", containerNumber: container.containerNumber, sealNumber: container.sealNumber }),
    description: "Ёмкость закрыта",
  });
  return container;
}

export function autoAssignShipment(
  data: DatabaseSnapshot,
  shipmentId: string,
  operatorId: string | null = null,
  now = new Date().toISOString(),
): { container: Container; item: ContainerItem; created: boolean } {
  const shipment = data.shipments.find((item) => item.id === shipmentId);
  if (!shipment) throw new AppError("SHIPMENT_NOT_FOUND", "Отправление не найдено", 404);
  assertEligibleAndRouted(data, shipment);

  const compatibleModels = data.containerModels
    .filter((model) => {
      const containerType = data.containerTypes.find((item) => item.id === model.containerTypeId);
      if (!containerType) return false;
      const groupAllowed = containerType.compatibleMailGroups.length === 0
        || (shipment.mailGroup !== null && containerType.compatibleMailGroups.includes(shipment.mailGroup));
      const typeAllowed = containerType.compatibleMailTypes.length === 0
        || containerType.compatibleMailTypes.includes(shipment.mailType);
      return groupAllowed && typeAllowed && model.maxWeightGrams >= model.tareWeightGrams + shipment.weightGrams;
    })
    .sort((left, right) => left.maxWeightGrams - right.maxWeightGrams || left.id.localeCompare(right.id));

  if (compatibleModels.length === 0) {
    const typeCompatible = data.containerTypes.some((type) => {
      const groupAllowed = type.compatibleMailGroups.length === 0
        || (shipment.mailGroup !== null && type.compatibleMailGroups.includes(shipment.mailGroup));
      const typeAllowed = type.compatibleMailTypes.length === 0
        || type.compatibleMailTypes.includes(shipment.mailType);
      return groupAllowed && typeAllowed;
    });
    throw new AppError(
      typeCompatible ? "CONTAINER_WEIGHT_EXCEEDED" : "NO_COMPATIBLE_CONTAINER",
      typeCompatible
        ? "Масса отправления превышает возможности доступных моделей ёмкостей"
        : "Нет типа ёмкости, совместимого с отправлением",
      409,
    );
  }

  const compatibleModelIds = new Set(compatibleModels.map((model) => model.id));
  const allowsComposition = (typeId: string, shipments: Shipment[]) => {
    const type = data.containerTypes.find(item => item.id === typeId)!;
    if (!containerCompatibility.some(entry => entry.containerType === type.name)) return true;
    const { category } = classifyContainer(type.name, shipments);
    return category !== null && compatibilityFor(category, type.name) === true;
  };
  const openContainer = data.containers
    .filter((container) =>
      container.status === "OPEN"
      && container.originOffice === shipment.originOffice
      && container.directionId === shipment.containerDirectionId
      && compatibleModelIds.has(container.containerModelId))
    .sort((left, right) => left.createdAt.localeCompare(right.createdAt) || left.id.localeCompare(right.id))
    .find((container) => {
      const model = compatibleModels.find((item) => item.id === container.containerModelId)!;
      if (container.tareWeightGrams + contentsWeight(data, container.id) + shipment.weightGrams > model.maxWeightGrams) return false;
      const currentShipments = data.containerItems
        .filter(item => item.containerId === container.id && item.removedAt === null && item.shipmentId !== null)
        .flatMap(item => data.shipments.find(current => current.id === item.shipmentId) ?? []);
      return allowsComposition(model.containerTypeId, [...currentShipments, shipment]);
    });

  let container = openContainer;
  let created = false;
  if (!container) {
    const model = compatibleModels.find(candidate => allowsComposition(candidate.containerTypeId, [shipment]));
    if (!model) {
      throw new AppError("NO_COMPATIBLE_CONTAINER", "По матрице совместимости нет подходящей ёмкости для категории отправления", 409);
    }
    const containerType = data.containerTypes.find((item) => item.id === model.containerTypeId)!;
    container = createContainerRecord(data, {
      originOffice: shipment.originOffice,
      directionId: shipment.containerDirectionId!,
      containerTypeId: containerType.id,
      containerModelId: model.id,
    }, now);
    created = true;
  }

  const item = addShipmentItem(data, shipment, container, now, operatorId);
  return { container, item, created };
}

export function addShipmentToContainer(
  data: DatabaseSnapshot,
  containerId: string,
  shipmentId: string,
  operatorId: string | null = null,
  now = new Date().toISOString(),
): { container: Container; item: ContainerItem } {
  const container = data.containers.find((item) => item.id === containerId);
  if (!container) throw new AppError("CONTAINER_NOT_FOUND", "Ёмкость не найдена", 404);
  if (container.status !== "OPEN") {
    throw new AppError("CONTAINER_NOT_OPEN", "Добавление допускается только в открытую ёмкость", 409);
  }
  const shipment = data.shipments.find((item) => item.id === shipmentId);
  if (!shipment) throw new AppError("SHIPMENT_NOT_FOUND", "Отправление не найдено", 404);
  assertEligibleAndRouted(data, shipment);
  if (container.originOffice !== shipment.originOffice
    || container.directionId !== shipment.containerDirectionId) {
    throw new AppError("CONTAINER_DIRECTION_MISMATCH", "Направление ёмкости не совпадает с маршрутом отправления", 409);
  }
  assertCompatible(data, container.containerTypeId, shipment);

  const model = data.containerModels.find((item) => item.id === container.containerModelId);
  if (!model) throw new AppError("CONTAINER_MODEL_NOT_FOUND", "Модель ёмкости не найдена", 500);
  const nextGrossWeight = container.tareWeightGrams + contentsWeight(data, container.id) + shipment.weightGrams;
  if (nextGrossWeight > model.maxWeightGrams) {
    throw new AppError("CONTAINER_WEIGHT_EXCEEDED", "Добавление превысит предельную массу ёмкости", 409, {
      currentGrossWeightGrams: container.tareWeightGrams + contentsWeight(data, container.id),
      shipmentWeightGrams: shipment.weightGrams,
      maxWeightGrams: model.maxWeightGrams,
    });
  }

  return { container, item: addShipmentItem(data, shipment, container, now, operatorId) };
}

export function removeContainerItem(
  data: DatabaseSnapshot,
  containerId: string,
  itemId: string,
  now = new Date().toISOString(),
): ContainerItem {
  const container = data.containers.find((item) => item.id === containerId);
  if (!container) throw new AppError("CONTAINER_NOT_FOUND", "Ёмкость не найдена", 404);
  if (container.status !== "OPEN") {
    throw new AppError("CONTAINER_NOT_OPEN", "Изменение допускается только в открытой ёмкости", 409);
  }
  const item = data.containerItems.find((candidate) =>
    candidate.id === itemId
    && candidate.containerId === containerId
    && candidate.removedAt === null);
  if (!item) throw new AppError("CONTAINER_ITEM_NOT_FOUND", "Активное вложение не найдено", 404);

  item.removedAt = now;
  if (item.shipmentId !== null) {
    const shipment = data.shipments.find((candidate) => candidate.id === item.shipmentId);
    if (shipment) {
      shipment.activeContainerId = null;
      shipment.status = shipment.eligibilityStatus === "ELIGIBLE" ? "VERIFIED" : "NEEDS_REVIEW";
      shipment.updatedAt = now;
    }
  }
  refreshContainerWeight(container, data, now);
  data.auditLogs.push({
    id: randomUUID(),
    eventType: "UPDATED",
    objectType: "CONTAINER",
    objectId: container.id,
    occurredAt: now,
    source: "API",
    changes: JSON.stringify({ removedItemId: item.id }),
    description: "Вложение исключено из ёмкости",
  });
  return item;
}
