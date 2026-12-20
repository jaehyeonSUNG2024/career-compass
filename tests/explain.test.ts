import assert from "node:assert/strict";
import test from "node:test";
import { factsFor, places, plainText } from "../src/lib/explain.ts";
import type { AxisPlain, IndustryScore, ScoredAxis } from "../src/lib/types.ts";

const growth: AxisPlain = {
  text: "{value}% 커짐",
  textNegative: "{value}% 작아짐",
  multiply: 1,
  digits: 1,
  caution: "주의",
};
const jobs: AxisPlain = { text: "1,000개 중 {value}개", multiply: 10, digits: 0, caution: "주의" };

const axis = (plain: AxisPlain) => ({ id: "x", spec: { label: "축", plain } }) as ScoredAxis;

/** 점수가 null이면 자료가 부족한 산업입니다. */
const row = (id: string, total: number | null, value: number | null = total): IndustryScore => ({
  industry: { id, name: id, shortName: id },
  axes: [{ axisId: "x", value, score: total, sampleSize: 1 }],
  total,
});

test("값을 쉬운 말로 바꾸고, 줄었을 때는 다른 문장을 쓴다", () => {
  assert.equal(plainText(5.975, growth), "6.0% 커짐");
  assert.equal(plainText(-1.25, growth), "1.3% 작아짐");
  assert.equal(plainText(0.9175, jobs), "1,000개 중 9개");
});

test("같은 숫자로 보이면 같은 순위이고, 자료가 부족하면 순위에서 빠진다", () => {
  const scores = [row("a", 90, 0.92), row("b", 80, 0.88), row("c", 70, 0.41), row("d", null, 5)];
  const facts = scores.map((s) => factsFor(s, scores, [axis(jobs)])[0]);
  assert.deepEqual(
    facts.map((f) => f.place),
    [1, 1, 3, null],
  );
  assert.equal(facts[0].share, 1);
  assert.ok(Math.abs(facts[2].share - 4 / 9) < 1e-9);
  assert.equal(facts[3].text, "자료 부족");
});

test("모두 줄었으면 막대를 그리지 않는다", () => {
  const scores = [row("a", 10, -1), row("b", 5, -2)];
  assert.deepEqual(
    scores.map((s) => factsFor(s, scores, [axis(growth)])[0].share),
    [0, 0],
  );
});

test("점수가 비슷하면 공동 순위로 묶는다", () => {
  const of = (...totals: (number | null)[]) =>
    places(totals.map((t, i) => row(String(i), t))).map((p) => `${p.tied ? "공동 " : ""}${p.place}`);
  assert.deepEqual(of(64, 42, 41), ["1", "공동 2", "공동 2"]);
  assert.deepEqual(of(64, 60, 59), ["공동 1", "공동 1", "3"]);
  assert.deepEqual(of(64, null, null), ["1", "null", "null"]);
});
