import { compatibilityFor } from "../references/referenceData.js";

export interface ClassificationShipment {
  mailType: string;
  category: string;
  rank: string | null;
  classification: string;
}

export interface ContainerClassification {
  category: string | null;
  attachmentType: string | null;
  markings: string[];
  rule: string | null;
  diagnostic: string | null;
}

export const invoiceColumns = [
  { code: "FIRST_CLASS", label: "С отпр. 1-го кл." },
  { code: "EMS", label: "EMS" },
  { code: "GOVERNMENT", label: "Правительственные" },
  { code: "INTERNATIONAL", label: "Международные" },
  { code: "INSURED", label: "Страховые" },
  { code: "REGISTERED", label: "С заказной корр." },
  { code: "SIMPLE", label: "С простой корр." },
  { code: "PRINTED_MATTER", label: "С печатью" },
  { code: "EMPTY_TARE", label: "Порожняя тара" },
  { code: "RPO_GROUP", label: "Группа РПО" },
] as const;

const emsTypes = new Set([
  "Отправление EMS", "Посылка курьер EMS", "EMS оптимальное", "Бизнес курьер",
  "Бизнес курьер экспресс", "EMS РТ", "EMS Тендер",
]);
const firstClassTypes = new Set([
  "Письмо 1 класса", "Бандероль 1 класса", "Бланк уведомления 1-го класса",
  "Бандероль-комплект", "Посылка 1 класса", "Посылка 1-го класса", "ВГПО 1 кл.",
]);
const insuredTypes = new Set([
  "Мелкий пакет", "Письмо 1 класса", "Бандероль 1 класса",
  "Бланк уведомления 1-го класса", "Курьер онлайн", "Бандероль-комплект",
  "Посылка 1 класса", "Посылка 1-го класса", "ВГПО 1 кл.",
]);
const insuredCategories = new Set([
  "С объявленной ценностью", "Обыкновенное", "С объявленной ценностью и наложенным платежом",
  "С объявленной ценностью и обязательный платежом", "Комбинированное обыкновенное",
  "Комбинированное с объявленной ценностью",
  "Комбинированное с объявленной стоимостью и обязательным платежом",
]);
const governmentRanks = new Set(["Правительственное", "Президентское", "1", "5"]);
const registeredCategories = new Set(["Заказное", "Заказные", "Заказное+простое", "Заказные+простые"]);
const simpleCategories = new Set(["Простое", "Простые"]);
const textByGraph: Record<string, string> = {
  EMS: "EMS",
  "1-ый класс": "FIRST_CLASS",
  "С ТМЦ": "INSURED",
  "Со счетами и ДМ": "SIMPLE",
  "С печатью": "PRINTED_MATTER",
  "С порожней тарой": "EMPTY_TARE",
  "Страховая": "INSURED",
  "Заказная": "REGISTERED",
  "Простая": "SIMPLE",
};

function isSupported(typeName: string, categories: string[]): boolean {
  return categories.some((category) => compatibilityFor(category, typeName) === true);
}

export function classifyContainer(
  typeName: string,
  shipments: ClassificationShipment[],
): ContainerClassification {
  const mailTypes = shipments.map((item) => item.mailType);
  const categories = shipments.map((item) => item.category);
  const ranks = shipments.map((item) => item.rank).filter((rank): rank is string => rank !== null);
  const markings: string[] = [];
  if (mailTypes.some((type) => firstClassTypes.has(type))) markings.push("1-ый класс");
  if (ranks.some((rank) => governmentRanks.has(rank))) markings.push("Правительственная");
  if (shipments.some((item) => item.classification === "Международная")) markings.push("Международная");

  let category: string | null = null;
  let rule: string | null = null;
  const allEms = mailTypes.length > 0 && mailTypes.every((type) => emsTypes.has(type));
  if (allEms && isSupported(typeName, ["EMS"])) {
    category = "EMS";
    rule = "Все вложенные отправления относятся к EMS; вид ёмкости разрешён для категории EMS.";
  } else if (mailTypes.some((type) => insuredTypes.has(type))) {
    category = "Страховая";
    rule = "Во вложении есть вид отправления, прямо указанный в правиле категории «Страховая».";
  } else if (categories.length > 0 && categories.every((value) => insuredCategories.has(value))) {
    category = "Страховая";
    rule = "Категории всех вложенных отправлений соответствуют перечню категории «Страховая».";
  } else if (ranks.some((rank) => governmentRanks.has(rank)) && isSupported(typeName, ["Страховая"])) {
    category = "Страховая";
    rule = "Правительственный/президентский разряд при разрешённом виде ёмкости.";
  } else if (categories.length > 0
    && categories.every((value) => registeredCategories.has(value))
    && isSupported(typeName, ["Заказная"])) {
    category = "Заказная";
    rule = "Все вложения имеют заказную категорию, вид ёмкости разрешён матрицей.";
  } else if (categories.length > 0
    && categories.every((value) => simpleCategories.has(value))
    && isSupported(typeName, ["Простая"])) {
    category = "Простая";
    rule = "Все вложения имеют простую категорию, вид ёмкости разрешён матрицей.";
  } else if (typeName === "Группа РПО" && !mailTypes.some((type) => emsTypes.has(type))) {
    category = "Заказная";
    rule = "Вид ёмкости — группа РПО; для графы накладной отдельно проверяется EMS.";
  } else if (isSupported(typeName, ["Сборная"])) {
    category = "Сборная";
    rule = "Применено заключительное правило категории «Сборная» для разрешённого вида ёмкости.";
  }

  const compatible = category === null ? undefined : compatibilityFor(category, typeName);
  const diagnostic = category === null
    ? `Не удалось определить категорию для вида ёмкости «${typeName}» и фактического состава.`
    : compatible === false
      ? `Категория «${category}» несовместима с видом ёмкости «${typeName}».`
      : compatible === undefined
        ? `Для категории «${category}» и вида ёмкости «${typeName}» нет строки в матрице совместимости.`
        : null;

  const attachmentType = category === null ? null
    : category === "EMS" ? "EMS"
      : markings.includes("1-ый класс") ? "1-ый класс"
        : category === "Страховая" ? "Страховая"
          : category === "Простая" ? "Письменная корреспонденция"
            : category === "С порожней тарой" ? "Порожняя тара"
              : category === "С ТМЦ" ? "Товарно-материальные ценности"
                : category === "С печатью" ? "Периодические печатные издания"
                  : category === "Со счетами и ДМ" ? "Счета и ДМ"
                    : "Письменная корреспонденция";

  return { category, attachmentType, markings, rule, diagnostic };
}

export function graphForContainer(
  classification: ContainerClassification,
  typeName: string,
): string | null {
  if (classification.category === "EMS") return "EMS";
  if (typeName === "Группа РПО") return "RPO_GROUP";
  if (!classification.category) return null;
  const registeredKind = ["Сборная", "Простая", "Страховая"].includes(classification.category);
  if (registeredKind && classification.markings.includes("1-ый класс")) return "FIRST_CLASS";
  if (registeredKind && classification.markings.includes("Правительственная")) return "GOVERNMENT";
  if (registeredKind && classification.markings.includes("Международная")) return "INTERNATIONAL";
  if (classification.category === "Сборная") return "INSURED";
  return textByGraph[classification.category] ?? null;
}
