import test from "node:test";
import assert from "node:assert/strict";
import { allocateStudyPlan, calculateCumulativeGpa, calculateGpa, calculateRequiredFutureGpa, calculateRequiredScore, normalizeDigits, parseNumber, textStatistics } from "../src/lib/format.js";

test("normalizes Persian and Arabic digits", () => {
  assert.equal(normalizeDigits("۱۸٫۵"), "18.5");
  assert.equal(parseNumber("۱۷/۵"), null);
  assert.equal(parseNumber("١٦٫٢٥"), 16.25);
});

test("calculates weighted semester GPA", () => {
  const result = calculateGpa([{ grade: 18, units: 3 }, { grade: 16, units: 2 }]);
  assert.equal(result.gpa, 17.2);
  assert.equal(result.units, 5);
});

test("calculates required score in remaining assessment", () => {
  const result = calculateRequiredScore({ current: 15, currentWeight: 40, target: 17 });
  assert.equal(result.required, 18.333333333333332);
  assert.equal(result.possible, true);
});

test("counts text statistics", () => {
  assert.deepEqual(textStatistics("one two\nthree"), {
    characters: 13, charactersNoSpaces: 11, words: 3, lines: 2
  });
});


test("calculates cumulative GPA using previous and current credits", () => {
  const result = calculateCumulativeGpa({
    previousGpa: 16,
    previousUnits: 40,
    currentCourses: [{ grade: 18, units: 10 }, { grade: 14, units: 2 }]
  });
  assert.equal(result.units, 52);
  assert.equal(result.gpa, (16 * 40 + (18 * 10 + 14 * 2)) / 52);
});


test("reports when the target grade is already achieved", () => {
  const result = calculateRequiredScore({ current: 19, currentWeight: 90, target: 17 });
  assert.equal(result.required, 0);
  assert.equal(result.alreadyAchieved, true);
  assert.equal(result.possible, true);
});


test("calculates required future GPA for a cumulative target", () => {
  const result = calculateRequiredFutureGpa({
    currentGpa: 15,
    completedUnits: 40,
    targetGpa: 16,
    futureUnits: 20
  });
  assert.equal(result.required, 18);
  assert.equal(result.possible, true);
});

test("marks an impossible cumulative GPA target", () => {
  const result = calculateRequiredFutureGpa({
    currentGpa: 12,
    completedUnits: 100,
    targetGpa: 18,
    futureUnits: 10
  });
  assert.equal(result.possible, false);
});

\ntest("allocates study time exactly and preserves a minimum per task", () => {
  const plan = allocateStudyPlan(120, [
    { task: "حقوق مدنی", priority: true },
    { task: "اصول فقه", priority: false },
    { task: "زبان", priority: false }
  ]);
  assert.equal(plan.reduce((sum, item) => sum + item.minutes, 0), 120);
  assert.ok(plan.every((item) => item.minutes >= 15));
  assert.ok(plan[0].minutes > plan[1].minutes);
});

test("rejects a study plan that cannot give each task the minimum time", () => {
  assert.throws(() => allocateStudyPlan(30, [
    { task: "درس اول" }, { task: "درس دوم" }, { task: "درس سوم" }
  ]), /حداقل ۱۵ دقیقه/);
});

test("counts Unicode characters and Persian words correctly", () => {
  assert.deepEqual(textStatistics("سلام دنیا 👋\\nحقوق عمومی"), {
    characters: 22, charactersNoSpaces: 19, words: 4, lines: 2
  });
});
