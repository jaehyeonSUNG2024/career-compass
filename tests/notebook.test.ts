import assert from "node:assert/strict";
import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { scoreIndustries } from "../src/lib/score.ts";
import type { AxisSeries, Industry, ScoredAxis } from "../src/lib/types.ts";

// Databricks 노트북의 Gold SQL을 SQLite에서 실행해 사이트의 점수 계산과 비교합니다.
// Bronze와 Silver는 Databricks 전용 문법이라 노트북 안의 검사 셀이 확인합니다.
const notebook = fs.readFileSync(new URL("../notebooks/industry_compass.py", import.meta.url), "utf8");
const goldTables = notebook
  .split("# COMMAND ----------")
  .filter((cell) => cell.includes("CREATE OR REPLACE TABLE gold_"))
  .map((cell) =>
    cell
      .replaceAll("# MAGIC ", "")
      .replace("%sql", "")
      .replace("CREATE OR REPLACE TABLE", "CREATE TABLE"),
  );

const industries: Industry[] = ["a", "b", "c"].map((id) => ({ id, name: `산업 ${id}`, shortName: id }));

function axis(id: string, min: number, max: number, minSample: number, rows: [string, number, number[]][]): ScoredAxis {
  const series: AxisSeries[] = rows.map(([industry, sampleSize, values]) => ({
    industry,
    sampleSize,
    points: values.map((value, i) => ({ period: `${2025 + Math.floor(i / 4)}-Q${(i % 4) + 1}`, value })),
  }));
  const plain = { text: "{value}", multiply: 1, digits: 1, caution: "" };
  const spec = { label: id, metric: "", unit: "%", scale: { min, max }, minSample, sampleLabel: "", sampleUnit: "", note: "", plain };
  return { id, provider: "", spec, data: { synthetic: false, retrievedAt: "2026-12-21", series } };
}

function runGold(axes: ScoredAxis[]) {
  const db = new DatabaseSync(":memory:");
  db.function("LEAST", (a, b) => Math.min(Number(a), Number(b)));
  db.function("GREATEST", (a, b) => Math.max(Number(a), Number(b)));
  db.exec(`
    CREATE TABLE dim_industry (industry TEXT, name TEXT);
    CREATE TABLE dim_axis (module TEXT, label TEXT, scale_min REAL, scale_max REAL, min_sample INTEGER);
    CREATE TABLE silver_industry
      (module TEXT, retrieved_at TEXT, industry TEXT, sample_size INTEGER, period TEXT, value REAL);
    INSERT INTO dim_axis VALUES ('reference', '참고', NULL, NULL, 1);
    INSERT INTO silver_industry VALUES ('reference', '2026-12-21', 'a', 5, '2026-Q1', 99);
  `);
  const addIndustry = db.prepare("INSERT INTO dim_industry VALUES (?, ?)");
  for (const i of industries) addIndustry.run(i.id, i.name);
  const addAxis = db.prepare("INSERT INTO dim_axis VALUES (?, ?, ?, ?, ?)");
  const addValue = db.prepare("INSERT INTO silver_industry VALUES (?, ?, ?, ?, ?, ?)");
  for (const { id, spec, data } of axes) {
    addAxis.run(id, spec.label, spec.scale.min, spec.scale.max, spec.minSample);
    for (const s of data.series) {
      for (const p of s.points) {
        addValue.run(id, "2026-12-21", s.industry, s.sampleSize, p.period, p.value);
        // 지난 수집분은 점수에 섞이지 않고 수정 내역에만 나타나야 합니다.
        addValue.run(id, "2026-12-14", s.industry, s.sampleSize, p.period, p.value - 1);
      }
    }
  }
  for (const sql of goldTables) db.exec(sql);
  return (sql: string) => db.prepare(sql).all() as Record<string, number | string | null>[];
}

const growth = axis("industry-gdp", -2, 10, 1, [
  ["a", 10, [50, 1, 2, 3, 4.5]], // 첫 분기는 최근 4개 분기 밖이라 빠져야 합니다.
  ["b", 10, [9, 12, 14, 11, 13]], // 범위를 넘어 100점
  ["c", 10, [-5, -4, -3, -6, -9]], // 범위보다 낮아 0점
]);
const hiring = axis("industry-hiring", 0, 1.5, 100, [
  ["a", 100, [0.2, 0.4, 0.5, 0.6, 0.7]],
  ["b", 500, [0.1, 0.1, 0.2, 0.3, 0.1]],
  ["c", 900, [1, 1.1, 1.2, 1.3, 1.4]],
]);

test("노트북의 Gold 점수가 사이트와 같다", () => {
  assert.equal(goldTables.length, 4);
  const query = runGold([growth, hiring]);
  const scores = scoreIndustries(industries, [growth, hiring], { "industry-gdp": 50, "industry-hiring": 50 });
  for (const { industry, axes, total } of scores) {
    for (const a of axes) {
      const [row] = query(`SELECT * FROM gold_axis_score WHERE industry = '${industry.id}' AND module = '${a.axisId}'`);
      assert.ok(Math.abs(Number(row.score) - a.score!) < 1e-9, `${industry.id} ${a.axisId}`);
    }
    assert.equal(query(`SELECT total FROM gold_compass WHERE industry = '${industry.id}'`)[0].total, total);
  }
  assert.equal(query("SELECT * FROM gold_axis_score WHERE module = 'reference'").length, 0);
});

test("노트북의 가중치별 점수가 사이트에서 가중치를 옮긴 결과와 같다", () => {
  const query = runGold([growth, hiring]);
  for (let w = 0; w <= 100; w += 10) {
    const scores = scoreIndustries(industries, [growth, hiring], { "industry-gdp": w, "industry-hiring": 100 - w });
    for (const { industry, total } of scores) {
      const [row] = query(
        `SELECT total FROM gold_weight_sensitivity WHERE growth_weight = ${w} AND industry = '${industry.id}'`,
      );
      assert.equal(row.total, total, `성장성 ${w}% ${industry.id}`);
    }
  }
});

test("표본이 부족하거나 값이 없는 산업은 노트북에서도 판단을 보류한다", () => {
  const partial = axis("industry-hiring", 0, 1.5, 100, [
    ["a", 99, [0.2, 0.4, 0.5, 0.6]],
    ["b", 500, [0.1, 0.1, 0.2, 0.3]],
  ]);
  const query = runGold([growth, partial]);
  assert.deepEqual(
    query("SELECT industry, total IS NULL AS held, place FROM gold_compass ORDER BY industry").map((r) => ({ ...r })),
    [
      { industry: "a", held: 1, place: null },
      { industry: "b", held: 0, place: 1 },
      { industry: "c", held: 1, place: null },
    ],
  );
  // 성장성만 보면 채용 자료가 없어도 세 산업을 모두 비교할 수 있습니다.
  assert.equal(query("SELECT * FROM gold_weight_sensitivity WHERE growth_weight = 100 AND total IS NULL").length, 0);
});

test("지난 수집분과 달라진 값만 수정 내역에 남는다", () => {
  const query = runGold([growth, hiring]);
  const rows = query("SELECT * FROM gold_revisions");
  assert.equal(rows.length, 30);
  assert.ok(rows.every((r) => r.retrieved_at === "2026-12-21" && Math.abs(Number(r.change) - 1) < 1e-9));
});
