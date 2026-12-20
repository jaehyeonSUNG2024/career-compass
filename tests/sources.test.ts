import assert from "node:assert/strict";
import test from "node:test";
import { loadSources, parseAxisData, parseManifest } from "../src/lib/sources.ts";

const manifest = {
  id: "sample",
  title: "예시",
  question: "질문",
  status: "planned",
  phase: 1,
  provider: "출처",
  schedule: "매주",
  sensitivity: "public",
  links: ["industry"],
  axis: null,
};

const series = (industry: string, periods: string[]) => ({
  industry,
  sampleSize: 10,
  points: periods.map((period) => ({ period, value: 1 })),
});

test("저장소의 모든 모듈이 규격에 맞는다", () => {
  const { industries, manifests, axes } = loadSources();
  assert.equal(industries.length, 3);
  assert.ok(manifests.length >= axes.length);
  assert.ok(axes.length > 0);
  for (const axis of axes) {
    assert.equal(axis.data.series.length, industries.length, `${axis.id}에 빠진 산업이 있습니다`);
  }
});

test("잘못된 manifest를 거부한다", () => {
  assert.doesNotThrow(() => parseManifest(manifest, "sample"));
  assert.throws(() => parseManifest(manifest, "other"), /폴더 이름/);
  assert.throws(() => parseManifest({ ...manifest, links: [] }, "sample"), /links/);
  assert.throws(() => parseManifest({ ...manifest, sensitivity: "?" }, "sample"), /sensitivity/);
});

test("가상 데이터 표시가 없는 demo.json을 거부한다", () => {
  const data = { synthetic: true, series: [series("it", ["2026-Q2", "2026-Q3"])] };
  assert.doesNotThrow(() => parseAxisData(data, "sample", ["it"]));
  assert.throws(() => parseAxisData({ ...data, synthetic: false }, "sample", ["it"]), /synthetic/);
  assert.throws(() => parseAxisData({ series: data.series }, "sample", ["it"]), /synthetic/);
});

test("산업 이름, 기간 순서, 기간 불일치를 검사한다", () => {
  const parse = (...s: ReturnType<typeof series>[]) =>
    parseAxisData({ synthetic: true, series: s }, "sample", ["it", "finance"]);
  assert.throws(() => parse(series("unknown", ["2026-Q3"])), /알 수 없는 산업/);
  assert.throws(() => parse(series("it", ["2026-Q3", "2026-Q2"])), /오래된 순서/);
  assert.throws(
    () => parse(series("it", ["2026-Q2", "2026-Q3"]), series("finance", ["2026-Q3"])),
    /기간이 같아야/,
  );
});
