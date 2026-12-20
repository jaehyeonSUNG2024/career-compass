import assert from "node:assert/strict";
import test from "node:test";
import { niceTicks } from "../src/lib/format.ts";
import {
  isScored,
  judge,
  rank,
  recentAverage,
  scoreIndustries,
  toScore,
} from "../src/lib/score.ts";
import type { AxisSource, Industry, ScoredAxis } from "../src/lib/types.ts";

const industries: Industry[] = [
  { id: "a", name: "A", shortName: "A" },
  { id: "b", name: "B", shortName: "B" },
];

function axis(id: string, values: Record<string, number>, sampleSize = 50): ScoredAxis {
  return {
    id,
    provider: "test",
    spec: {
      label: id,
      metric: id,
      unit: "%",
      scale: { min: 0, max: 100 },
      minSample: 10,
      sampleLabel: "기업",
      sampleUnit: "곳",
      note: "예시",
      plain: { text: "{value}", multiply: 1, digits: 0, caution: "주의" },
    },
    data: {
      synthetic: true,
      series: Object.entries(values).map(([industry, value]) => ({
        industry,
        sampleSize,
        points: [{ period: "2026-Q3", value }],
      })),
    },
  };
}

test("scale이 없는 참고 지표는 점수에서 빠진다", () => {
  const scored = axis("x", { a: 80, b: 20 });
  const reference: AxisSource = { ...scored, id: "ref", spec: { ...scored.spec, scale: null } };
  assert.deepEqual([scored, reference].filter(isScored).map((a) => a.id), ["x"]);
});

test("최근 4개 분기만 평균한다", () => {
  const points = [100, 1, 2, 3, 4].map((value, i) => ({ period: `p${i}`, value }));
  assert.equal(recentAverage(points), 2.5);
  assert.equal(recentAverage([]), null);
});

test("점수는 고정 범위로 환산하고 0~100을 벗어나지 않는다", () => {
  const scale = { min: -10, max: 30 };
  assert.equal(toScore(10, scale), 50);
  assert.equal(toScore(-50, scale), 0);
  assert.equal(toScore(99, scale), 100);
});

test("가중치를 바꾸면 순위가 바뀐다", () => {
  const axes = [axis("x", { a: 80, b: 20 }), axis("y", { a: 10, b: 60 })];
  const top = (x: number, y: number) =>
    rank(scoreIndustries(industries, axes, { x, y }))[0].industry.id;
  assert.equal(top(100, 0), "a");
  assert.equal(top(0, 100), "b");
});

test("표본이 부족하거나 값이 없으면 판단을 보류한다", () => {
  const weights = { x: 50, y: 50 };
  const small = scoreIndustries(industries, [axis("x", { a: 80, b: 20 }, 9)], weights);
  assert.deepEqual(small.map((s) => s.total), [null, null]);
  assert.equal(judge(small, weights).kind, "hold");

  const missing = scoreIndustries(
    industries,
    [axis("x", { a: 80, b: 20 }), axis("y", { a: 10 })],
    weights,
  );
  assert.equal(missing[0].total, 45);
  assert.equal(missing[1].total, null);
});

test("가중치가 0인 축은 값이 없어도 영향을 주지 않는다", () => {
  const axes = [axis("x", { a: 80, b: 20 }), axis("y", { a: 10 })];
  const scores = scoreIndustries(industries, axes, { x: 50, y: 0 });
  assert.deepEqual(scores.map((s) => s.total), [80, 20]);
});

test("차이가 5점 미만이면 우열을 말하지 않는다", () => {
  const weights = { x: 50 };
  const kind = (a: number, b: number) =>
    judge(scoreIndustries(industries, [axis("x", { a, b })], weights), weights).kind;
  assert.equal(kind(54, 50), "close");
  assert.equal(kind(55, 50), "lead");
  assert.equal(judge([], { x: 0 }).kind, "no-weights");
});

test("눈금은 범위를 포함하는 깔끔한 숫자다", () => {
  assert.deepEqual(niceTicks(-4, 14), [-5, 0, 5, 10, 15]);
  assert.deepEqual(niceTicks(0, 2), [0, 0.5, 1, 1.5, 2]);
});
