import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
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

const axis = {
  label: "축",
  metric: "지표",
  unit: "%",
  scale: { min: 0, max: 1 },
  minSample: 1,
  sampleLabel: "기업",
  sampleUnit: "곳",
  note: "한계",
  plain: { text: "{value}% 커짐", multiply: 1, digits: 1, caution: "주의" },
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

test("scale은 올바른 범위이거나, 참고 지표일 때만 null이다", () => {
  const parse = (scale: unknown) =>
    parseManifest({ ...manifest, axis: { ...axis, scale } }, "sample");
  assert.doesNotThrow(() => parse({ min: 0, max: 1 }));
  assert.doesNotThrow(() => parse(null));
  assert.throws(() => parse(undefined), /scale/);
  assert.throws(() => parse({ min: 1, max: 1 }), /scale/);
});

test("점수에 쓰는 축에는 쉬운 설명이 있어야 한다", () => {
  const parse = (change: object) =>
    parseManifest({ ...manifest, axis: { ...axis, ...change } }, "sample");
  assert.throws(() => parse({ plain: null }), /plain/);
  assert.throws(() => parse({ plain: { ...axis.plain, text: "값 없음" } }), /plain/);
  assert.doesNotThrow(() => parse({ plain: null, scale: null }));
});

test("가상 데이터 표시가 없는 demo.json을 거부한다", () => {
  const data = { synthetic: true, series: [series("it", ["2026-Q2", "2026-Q3"])] };
  assert.doesNotThrow(() => parseAxisData(data, "sample", ["it"]));
  assert.throws(() => parseAxisData({ ...data, synthetic: false }, "sample", ["it"]), /synthetic/);
  assert.throws(() => parseAxisData({ series: data.series }, "sample", ["it"]), /synthetic/);
});

test("data.json은 실제 값 표시와 수집일이 있어야 한다", () => {
  const parse = (extra: object) =>
    parseAxisData({ series: [series("it", ["2026-Q3"])], ...extra }, "sample", ["it"], "data.json");
  assert.doesNotThrow(() => parse({ synthetic: false, retrievedAt: "2026-12-20" }));
  assert.throws(() => parse({ synthetic: true, retrievedAt: "2026-12-20" }), /synthetic/);
  assert.throws(() => parse({ synthetic: false }), /수집일/);
});

test("data.json이 있으면 demo.json 대신 쓰고, 공개 모듈에서만 허용한다", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "compass-"));
  const write = (file: string, value: unknown) =>
    fs.writeFileSync(path.join(root, file), JSON.stringify(value));
  const active = { ...manifest, status: "active", axis };
  try {
    fs.mkdirSync(path.join(root, "sample"));
    write("industries.json", [{ id: "it", name: "IT", shortName: "IT" }]);
    write("sample/manifest.json", active);
    write("sample/demo.json", { synthetic: true, series: [series("it", ["2026-Q3"])] });
    assert.equal(loadSources(root).axes[0].data.synthetic, true);

    write("sample/data.json", {
      synthetic: false,
      retrievedAt: "2026-12-20",
      series: [series("it", ["2026-Q3"])],
    });
    assert.equal(loadSources(root).axes[0].data.synthetic, false);

    write("sample/manifest.json", { ...active, sensitivity: "high" });
    assert.throws(() => loadSources(root), /공개 데이터가 아닌/);
  } finally {
    fs.rmSync(root, { recursive: true });
  }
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
