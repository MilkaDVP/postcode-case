import assert from "node:assert/strict";
import test from "node:test";
import {
  attachmentTypes,
  containerCategories,
  containerCompatibility,
  mailRanks,
  compatibilityFor,
} from "../src/modules/references/referenceData.js";
import { classifyContainer, graphForContainer } from "../src/modules/documents/containerClassification.js";

test("customer reference tables include every rank, category, attachment type, and compatibility cell", () => {
  assert.deepEqual(mailRanks.map((item) => item.code), ["0", "1", "2", "3", "4", "5", "7", "8"]);
  assert.equal(containerCategories.length, 9);
  assert.equal(attachmentTypes.length, 10);
  assert.equal(containerCompatibility.length, 81);
  assert.equal(compatibilityFor("Страховая", "Мешок"), true);
  assert.equal(compatibilityFor("Страховая", "Мешок М"), false);
  assert.equal(compatibilityFor("EMS", "Коробка"), true);
});

test("container classification follows EMS-first precedence and reports its source rule", () => {
  const result = classifyContainer("Контейнер", [{
    mailType: "Отправление EMS",
    category: "Заказное",
    rank: null,
    classification: "Внутренняя",
  }]);

  assert.equal(result.category, "EMS");
  assert.equal(result.attachmentType, "EMS");
  assert.equal(result.diagnostic, null);
  assert.equal(graphForContainer(result, "Контейнер"), "EMS");
});

test("unsupported category combinations return a diagnostic instead of a guessed category", () => {
  const result = classifyContainer("Газетная пачка", [{
    mailType: "Письмо",
    category: "Не определено",
    rank: null,
    classification: "Внутренняя",
  }]);

  assert.equal(result.category, null);
  assert.match(result.diagnostic ?? "", /Не удалось определить категорию/);
});
