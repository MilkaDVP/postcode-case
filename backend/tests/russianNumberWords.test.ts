import assert from "node:assert/strict";
import test from "node:test";
import { russianNumberWords } from "../src/modules/documents/russianNumberWords.js";

test("Russian number words use correct thousands and gender forms", () => {
  assert.equal(russianNumberWords(0), "ноль");
  assert.equal(russianNumberWords(1), "один");
  assert.equal(russianNumberWords(1, "feminine"), "одна");
  assert.equal(russianNumberWords(21, "feminine"), "двадцать одна");
  assert.equal(russianNumberWords(1001), "одна тысяча один");
  assert.equal(russianNumberWords(24000), "двадцать четыре тысячи");
});

test("Russian number words reject values outside supported integer range", () => {
  assert.throws(() => russianNumberWords(-1), RangeError);
  assert.throws(() => russianNumberWords(1.5), RangeError);
  assert.throws(() => russianNumberWords(1_000_000_000), RangeError);
});
