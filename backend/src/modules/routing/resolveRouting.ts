import type { DatabaseSnapshot } from "../../repositories/database.types.js";
import type { RoutingPlan, RoutingResolution } from "./routing.types.js";
import type { Shipment } from "../shipments/shipment.types.js";

function isPostalIndexInRange(index: string | null, from: string | null, to: string | null): boolean {
  if (from === null && to === null) return true;
  if (!index || !/^\d+$/.test(index)) return false;
  if (from !== null && (!/^\d+$/.test(from) || index.length !== from.length || index < from)) return false;
  if (to !== null && (!/^\d+$/.test(to) || index.length !== to.length || index > to)) return false;
  return true;
}

function matchesPlan(shipment: Shipment, originOffice: string, plan: RoutingPlan): boolean {
  return plan.isActive
    && plan.originOffice === originOffice
    && plan.classification === shipment.classification
    && plan.mailType === shipment.mailType
    && plan.category === shipment.category
    && plan.rank === shipment.rank
    && plan.dispatchMethod === shipment.dispatchMethod
    && (plan.destinationCountryCode === null
      || plan.destinationCountryCode === shipment.destinationCountryCode)
    && isPostalIndexInRange(
      shipment.destinationIndex,
      plan.destinationIndexFrom,
      plan.destinationIndexTo,
    );
}

export function resolveShipmentRouting(
  shipment: Shipment,
  originOffice: string,
  plans: RoutingPlan[],
): RoutingResolution {
  const matches = plans
    .filter((plan) => matchesPlan(shipment, originOffice, plan))
    .sort((left, right) => left.id.localeCompare(right.id));
  const matchedRuleIds = matches.map((plan) => plan.id);

  if (matches.length === 0) {
    return {
      status: "NOT_FOUND",
      matchedRuleIds,
      message: "Направление не найдено. Сверьте индекс назначения и реквизиты отправления.",
    };
  }
  if (matches.length > 1) {
    return {
      status: "AMBIGUOUS",
      matchedRuleIds,
      message: "Подходят несколько направлений. Уточните план направлений перед вложением.",
    };
  }

  const [rule] = matches;
  return {
    status: "RESOLVED",
    ruleId: rule!.id,
    containerDirectionId: rule!.containerDirectionId,
    invoiceDirectionId: rule!.invoiceDirectionId,
    matchedRuleIds,
  };
}

export function saveShipmentRouting(
  shipment: Shipment,
  originOffice: string,
  data: DatabaseSnapshot,
): RoutingResolution {
  const resolution = resolveShipmentRouting(shipment, originOffice, data.routingPlans);
  shipment.containerDirectionId = resolution.status === "RESOLVED"
    ? resolution.containerDirectionId!
    : null;
  shipment.invoiceDirectionId = resolution.status === "RESOLVED"
    ? resolution.invoiceDirectionId!
    : null;
  return resolution;
}
