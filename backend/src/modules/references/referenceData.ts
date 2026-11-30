import { readFileSync } from "node:fs";

type SourceTables = {
  ranks: string[][];
  contents: string[][];
  forms: string[][];
  rules: string[][];
};

const source = JSON.parse(
  readFileSync(new URL("../../../data/reference/additional.json", import.meta.url), "utf8"),
) as SourceTables;

const categoryCodes: Record<string, string> = {
  EMS: "EMS",
  "Страховая": "INSURED",
  "Заказная": "REGISTERED",
  "Сборная": "MIXED_REGISTERED",
  "Простая": "SIMPLE",
  "С ТМЦ": "GOODS",
  "С порожней тарой": "EMPTY_TARE",
  "С печатью": "PRINTED_MATTER",
  "Со счетами и ДМ": "ACCOUNTS_AND_DM",
};

const attachmentCodes: Record<string, string> = {
  "Смешанная": "MIXED",
  EMS: "EMS",
  "1-ый класс": "FIRST_CLASS",
  "Страховая": "INSURED",
  "Письменная корреспонденция": "WRITTEN_CORRESPONDENCE",
  "Простая": "SIMPLE",
  "Порожняя тара": "EMPTY_TARE",
  "Товарно-материальные ценности": "GOODS",
  "Периодические печатные издания": "PRINTED_MATTER",
  "Счета и ДМ": "ACCOUNTS_AND_DM",
};

export interface MailRankReference {
  code: string;
  name: string;
  allowedMailTypes: string;
}

export interface ContainerCategoryReference {
  code: string;
  name: string;
  attachmentGroup: string;
  rule: string;
  priority: number;
}

export interface AttachmentTypeReference {
  code: string;
  name: string;
  sourceGroup: string;
  rule: string;
  priority: number;
}

export interface ContainerCompatibilityReference {
  categoryCode: string;
  categoryName: string;
  containerType: string;
  allowed: boolean;
  sourceOrder: number;
}

export const mailRanks: MailRankReference[] = source.ranks
  .slice(3)
  .filter((row) => row[0] && row[1])
  .map(([name, code, allowedMailTypes]) => ({
    code: code!,
    name: name!,
    allowedMailTypes: allowedMailTypes ?? "",
  }));

export const containerCategories: ContainerCategoryReference[] = source.contents
  .slice(1)
  .filter((row) => row[0] && row[1])
  .map(([attachmentGroup, name, rule], index) => ({
    code: categoryCodes[name!] ?? name!,
    name: name!,
    attachmentGroup: attachmentGroup!,
    rule: rule ?? "",
    priority: index + 1,
  }));

const rulesByName = new Map(source.rules.slice(1).map((row, index) => [
  row[1]!,
  { sourceGroup: row[0] ?? "", rule: row[2] ?? "", priority: index + 1 },
]));

export const attachmentTypes: AttachmentTypeReference[] = [...rulesByName]
  .filter(([name]) => name in attachmentCodes)
  .map(([name, details]) => ({
    code: attachmentCodes[name]!,
    name,
    sourceGroup: details.sourceGroup,
    rule: details.rule,
    priority: details.priority,
  }));

export const containerCompatibility: ContainerCompatibilityReference[] = (() => {
  const headers = source.forms[1] ?? [];
  const result: ContainerCompatibilityReference[] = [];
  for (const [rowIndex, row] of source.forms.slice(2).entries()) {
    const categoryName = row[1];
    if (!categoryName || !categoryCodes[categoryName]) continue;
    for (let column = 2; column < headers.length; column += 1) {
      const containerType = headers[column];
      const cell = row[column];
      if (!containerType || (cell !== "+" && cell !== "-")) continue;
      result.push({
        categoryCode: categoryCodes[categoryName]!,
        categoryName,
        containerType,
        allowed: cell === "+",
        sourceOrder: rowIndex + 1,
      });
    }
  }
  return result;
})();

export function compatibilityFor(categoryName: string, containerType: string): boolean | undefined {
  return containerCompatibility.find((item) =>
    item.categoryName === categoryName && item.containerType === containerType)?.allowed;
}

export function getReferenceData() {
  return {
    source: "Дополнительные справочники.docx",
    mailRanks,
    containerCategories,
    attachmentTypes,
    containerCompatibility,
  };
}
