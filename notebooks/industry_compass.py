# Databricks notebook source
# MAGIC %md
# MAGIC # 산업 나침반
# MAGIC
# MAGIC GitHub Actions가 모은 `sources/*/data.json`을 읽어 세 단계 테이블로 만듭니다.
# MAGIC
# MAGIC | 단계 | 테이블 | 내용 |
# MAGIC |---|---|---|
# MAGIC | Bronze | `bronze_industry` | 받은 파일 원문. 수집일마다 한 줄씩 쌓입니다 |
# MAGIC | Silver | `silver_industry` | 산업·분기별로 펼친 값 |
# MAGIC | Gold | `gold_axis_score`, `gold_compass` | 사이트와 같은 방식의 점수와 순위 |
# MAGIC | Gold | `gold_weight_sensitivity` | 가중치를 바꿔도 순위가 유지되는지 |
# MAGIC | Gold | `gold_revisions` | 이미 나온 통계가 나중에 얼마나 고쳐졌는지 |
# MAGIC
# MAGIC 위에서부터 차례로 실행하면 됩니다. 여러 번 실행해도 결과는 같습니다.

# COMMAND ----------

import json
from datetime import date
from pathlib import Path

dbutils.widgets.text("repo_path", "", "Git 폴더 경로 (비워 두면 자동으로 찾음)")


def find_root() -> Path:
    given = dbutils.widgets.get("repo_path").strip()
    for folder in [Path(given)] if given else [Path.cwd(), *Path.cwd().parents]:
        if (folder / "sources" / "industries.json").exists():
            return folder
    raise FileNotFoundError(
        "sources 폴더를 찾지 못했습니다. 위쪽 repo_path 칸에 /Workspace로 시작하는 Git 폴더 경로를 넣어 주세요."
    )


SOURCES = find_root() / "sources"
print(SOURCES)

spark.sql("CREATE SCHEMA IF NOT EXISTS career_compass")
spark.sql("USE SCHEMA career_compass")

# COMMAND ----------

# MAGIC %md
# MAGIC ## Bronze: 원문 쌓기
# MAGIC
# MAGIC 사이트는 최신 값만 보여주지만 여기서는 지난 수집분도 남깁니다. 같은 수집일의 파일을 다시 읽으면 중복 없이 갱신합니다.

# COMMAND ----------

snapshots, axes = [], []
for folder in sorted(p for p in SOURCES.iterdir() if (p / "data.json").exists()):
    payload = (folder / "data.json").read_text("utf-8")
    snapshots.append((folder.name, date.fromisoformat(json.loads(payload)["retrievedAt"]), payload))

    axis = json.loads((folder / "manifest.json").read_text("utf-8"))["axis"]
    scale = axis["scale"]  # 점수에 쓰지 않는 참고 지표는 None입니다.
    axes.append(
        (
            folder.name,
            axis["label"],
            float(scale["min"]) if scale else None,
            float(scale["max"]) if scale else None,
            int(axis["minSample"]),
        )
    )
industries = [(i["id"], i["name"]) for i in json.loads((SOURCES / "industries.json").read_text("utf-8"))]


def replace_table(name: str, rows: list[tuple], schema: str) -> None:
    frame = spark.createDataFrame(rows, schema)
    frame.write.mode("overwrite").option("overwriteSchema", "true").saveAsTable(name)


replace_table("dim_industry", industries, "industry STRING, name STRING")
replace_table(
    "dim_axis",
    axes,
    "module STRING, label STRING, scale_min DOUBLE, scale_max DOUBLE, min_sample BIGINT",
)
spark.createDataFrame(snapshots, "module STRING, retrieved_at DATE, payload STRING").createOrReplaceTempView("incoming")

# COMMAND ----------

# MAGIC %sql
# MAGIC CREATE TABLE IF NOT EXISTS bronze_industry (module STRING, retrieved_at DATE, payload STRING)

# COMMAND ----------

# MAGIC %sql
# MAGIC MERGE INTO bronze_industry AS b
# MAGIC USING incoming AS i
# MAGIC ON b.module = i.module AND b.retrieved_at = i.retrieved_at
# MAGIC WHEN MATCHED AND b.payload <> i.payload THEN UPDATE SET payload = i.payload
# MAGIC WHEN NOT MATCHED THEN INSERT (module, retrieved_at, payload) VALUES (i.module, i.retrieved_at, i.payload)

# COMMAND ----------

# MAGIC %md
# MAGIC ## Silver: 산업·분기별로 펼치기

# COMMAND ----------

# MAGIC %sql
# MAGIC CREATE OR REPLACE TABLE silver_industry AS
# MAGIC WITH parsed AS (
# MAGIC   SELECT module, retrieved_at,
# MAGIC     from_json(
# MAGIC       payload,
# MAGIC       'series ARRAY<STRUCT<industry: STRING, sampleSize: BIGINT, points: ARRAY<STRUCT<period: STRING, value: DOUBLE>>>>'
# MAGIC     ) AS body
# MAGIC   FROM bronze_industry
# MAGIC )
# MAGIC SELECT module, retrieved_at, s.industry, s.sampleSize AS sample_size, p.period, p.value
# MAGIC FROM parsed
# MAGIC LATERAL VIEW explode(body.series) series_rows AS s
# MAGIC LATERAL VIEW explode(s.points) point_rows AS p

# COMMAND ----------

# 이번에 읽은 파일의 값이 빠짐없이 들어갔는지 확인합니다. 다르면 여기서 멈추고 Gold는 지난번 값이 남습니다.
expected = {
    (module, day, s["industry"], p["period"]): float(p["value"])
    for module, day, payload in snapshots
    for s in json.loads(payload)["series"]
    for p in s["points"]
}
loaded = {
    (r.module, r.retrieved_at, r.industry, r.period): r.value
    for r in spark.sql(
        "SELECT s.* FROM silver_industry s JOIN incoming i ON s.module = i.module AND s.retrieved_at = i.retrieved_at"
    ).collect()
}
if loaded != expected:
    raise ValueError(f"Silver의 값이 원본과 다릅니다 (원본 {len(expected)}개, 테이블 {len(loaded)}개).")
print(f"원본과 같은 값 {len(loaded)}개를 확인했습니다.")

# COMMAND ----------

# MAGIC %md
# MAGIC ## Gold: 점수와 순위
# MAGIC
# MAGIC 최근 4개 분기 평균을 정해진 범위로 0~100점으로 바꿉니다. 표본이 기준보다 작으면 점수를 비워 판단을 보류합니다.
# MAGIC 아래 계산이 사이트의 `src/lib/score.ts`와 같은지 저장소의 `tests/notebook.test.ts`가 검사합니다.

# COMMAND ----------

# MAGIC %sql
# MAGIC CREATE OR REPLACE TABLE gold_axis_score AS
# MAGIC WITH latest AS (
# MAGIC   SELECT module, MAX(retrieved_at) AS retrieved_at
# MAGIC   FROM silver_industry
# MAGIC   GROUP BY module
# MAGIC ),
# MAGIC ordered AS (
# MAGIC   SELECT s.module, s.industry, s.sample_size, s.value,
# MAGIC     ROW_NUMBER() OVER (PARTITION BY s.module, s.industry ORDER BY s.period DESC) AS recency
# MAGIC   FROM silver_industry s
# MAGIC   JOIN latest l ON s.module = l.module AND s.retrieved_at = l.retrieved_at
# MAGIC ),
# MAGIC recent AS (
# MAGIC   SELECT module, industry, MAX(sample_size) AS sample_size, AVG(value) AS recent_avg
# MAGIC   FROM ordered
# MAGIC   WHERE recency <= 4
# MAGIC   GROUP BY module, industry
# MAGIC )
# MAGIC SELECT i.industry, i.name, x.module, x.label, r.recent_avg, r.sample_size,
# MAGIC   CASE WHEN r.sample_size >= x.min_sample
# MAGIC     THEN LEAST(1, GREATEST(0, (r.recent_avg - x.scale_min) / (x.scale_max - x.scale_min))) * 100
# MAGIC   END AS score
# MAGIC FROM dim_industry i
# MAGIC CROSS JOIN dim_axis x
# MAGIC LEFT JOIN recent r ON r.module = x.module AND r.industry = i.industry
# MAGIC WHERE x.scale_min IS NOT NULL

# COMMAND ----------

# MAGIC %sql
# MAGIC CREATE OR REPLACE TABLE gold_compass AS
# MAGIC WITH totals AS (
# MAGIC   SELECT industry, name, CASE WHEN COUNT(score) = COUNT(*) THEN ROUND(AVG(score)) END AS total
# MAGIC   FROM gold_axis_score
# MAGIC   GROUP BY industry, name
# MAGIC )
# MAGIC SELECT industry, name, total,
# MAGIC   CASE WHEN total IS NOT NULL THEN RANK() OVER (ORDER BY total DESC) END AS place,
# MAGIC   total - LEAD(total) OVER (ORDER BY total DESC) AS gap_to_next
# MAGIC FROM totals

# COMMAND ----------

# MAGIC %sql
# MAGIC SELECT place, name, total, gap_to_next FROM gold_compass ORDER BY place

# COMMAND ----------

# MAGIC %md
# MAGIC ## Gold: 가중치를 바꿔도 결론이 같은가
# MAGIC
# MAGIC 성장 속도의 가중치를 0%부터 100%까지 바꿔 봅니다. 나머지는 빈 일자리의 가중치입니다.
# MAGIC 1위가 계속 같으면 믿을 만한 결론이고, 중간에 바뀌면 무엇을 중요하게 보느냐에 달린 문제입니다.

# COMMAND ----------

# MAGIC %sql
# MAGIC CREATE OR REPLACE TABLE gold_weight_sensitivity AS
# MAGIC WITH grid(growth_weight) AS (
# MAGIC   VALUES (0), (10), (20), (30), (40), (50), (60), (70), (80), (90), (100)
# MAGIC ),
# MAGIC weighted AS (
# MAGIC   SELECT g.growth_weight, s.industry, s.name, s.score,
# MAGIC     CASE WHEN s.module = 'industry-gdp' THEN g.growth_weight ELSE 100 - g.growth_weight END AS weight
# MAGIC   FROM gold_axis_score s
# MAGIC   CROSS JOIN grid g
# MAGIC ),
# MAGIC totals AS (
# MAGIC   SELECT growth_weight, industry, name,
# MAGIC     CASE WHEN COUNT(score) = COUNT(*) THEN ROUND(SUM(score * weight) / SUM(weight)) END AS total
# MAGIC   FROM weighted
# MAGIC   WHERE weight > 0
# MAGIC   GROUP BY growth_weight, industry, name
# MAGIC )
# MAGIC SELECT growth_weight, industry, name, total,
# MAGIC   CASE WHEN total IS NOT NULL
# MAGIC     THEN RANK() OVER (PARTITION BY growth_weight ORDER BY total DESC)
# MAGIC   END AS place
# MAGIC FROM totals

# COMMAND ----------

# MAGIC %sql
# MAGIC SELECT growth_weight, name, total, place FROM gold_weight_sensitivity ORDER BY growth_weight, place

# COMMAND ----------

# MAGIC %md
# MAGIC ## Gold: 통계가 나중에 고쳐졌는가
# MAGIC
# MAGIC 성장률은 발표 뒤에 수정되기도 합니다. 같은 분기의 값이 지난 수집 때와 달라지면 여기에 남습니다.
# MAGIC 수집분이 한 번뿐일 때는 비어 있는 것이 정상입니다.

# COMMAND ----------

# MAGIC %sql
# MAGIC CREATE OR REPLACE TABLE gold_revisions AS
# MAGIC WITH compared AS (
# MAGIC   SELECT module, industry, period, retrieved_at, value,
# MAGIC     LAG(value) OVER (PARTITION BY module, industry, period ORDER BY retrieved_at) AS previous_value
# MAGIC   FROM silver_industry
# MAGIC )
# MAGIC SELECT module, industry, period, retrieved_at, previous_value, value, value - previous_value AS change
# MAGIC FROM compared
# MAGIC WHERE value <> previous_value

# COMMAND ----------

# MAGIC %sql
# MAGIC SELECT * FROM gold_revisions ORDER BY retrieved_at DESC, module, industry, period
