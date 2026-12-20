import fs from "node:fs";
import path from "node:path";
import type { AxisData, AxisSource, Industry, Manifest } from "./types.ts";

const SENSITIVITIES = ["public", "medium", "high", "very-high"];
const LINKS = ["company", "industry", "skill", "date"];
const PERIOD = /^\d{4}-Q[1-4]$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function check(condition: unknown, folder: string, message: string): asserts condition {
  if (!condition) throw new Error(`sources/${folder}: ${message}`);
}

const isText = (v: unknown) => typeof v === "string" && v.trim() !== "";

export function parseManifest(raw: unknown, folder: string): Manifest {
  const m = raw as Manifest;
  check(m && typeof m === "object", folder, "manifest.json이 객체가 아닙니다");
  check(m.id === folder, folder, `id가 폴더 이름과 다릅니다 (${m.id})`);
  for (const key of ["title", "question", "provider", "schedule"] as const) {
    check(isText(m[key]), folder, `${key}가 비어 있습니다`);
  }
  check(m.status === "active" || m.status === "planned", folder, "status는 active 또는 planned입니다");
  check(Number.isInteger(m.phase), folder, "phase는 정수입니다");
  check(SENSITIVITIES.includes(m.sensitivity), folder, "sensitivity 값이 올바르지 않습니다");
  check(
    Array.isArray(m.links) && m.links.length > 0 && m.links.every((l) => LINKS.includes(l)),
    folder,
    "links에는 company, industry, skill, date 중 하나 이상이 필요합니다",
  );
  check(m.axis !== undefined, folder, "axis가 없습니다. 비교 축이 아니면 null로 둡니다");
  if (m.axis) {
    for (const key of ["label", "metric", "unit", "sampleLabel", "sampleUnit", "note"] as const) {
      check(isText(m.axis[key]), folder, `axis.${key}가 비어 있습니다`);
    }
    check(
      m.axis.scale === null || m.axis.scale?.min < m.axis.scale?.max,
      folder,
      "axis.scale은 min < max여야 합니다. 점수에 쓰지 않는 참고 지표면 null로 둡니다",
    );
    check(m.axis.minSample > 0, folder, "axis.minSample은 0보다 커야 합니다");
    const { plain } = m.axis;
    check(
      m.axis.scale === null ||
        (plain?.text?.includes("{value}") &&
          isText(plain.caution) &&
          plain.multiply > 0 &&
          Number.isInteger(plain.digits)),
      folder,
      "점수에 쓰는 축에는 axis.plain(text의 {value}, multiply, digits, caution)이 필요합니다",
    );
  }
  return m;
}

export function parseAxisData(
  raw: unknown,
  folder: string,
  industryIds: string[],
  file: "demo.json" | "data.json" = "demo.json",
): AxisData {
  const d = raw as AxisData;
  // 가상 값과 실제 값이 서로의 이름으로 화면에 나가는 것을 막는 검사입니다.
  const synthetic = file === "demo.json";
  check(d?.synthetic === synthetic, folder, `${file}에는 "synthetic": ${synthetic}가 필요합니다`);
  if (!d.synthetic) {
    check(DATE.test(d.retrievedAt), folder, "data.json에는 수집일 retrievedAt(2026-12-20 형식)이 필요합니다");
  }
  check(Array.isArray(d.series) && d.series.length > 0, folder, "series가 비어 있습니다");
  const periods = d.series[0].points.map((p) => p.period);
  for (const s of d.series) {
    check(industryIds.includes(s.industry), folder, `알 수 없는 산업입니다 (${s.industry})`);
    check(Number.isInteger(s.sampleSize) && s.sampleSize >= 0, folder, "sampleSize가 올바르지 않습니다");
    check(s.points.length > 0, folder, `${s.industry}의 points가 비어 있습니다`);
    check(
      s.points.length === periods.length && s.points.every((p, i) => p.period === periods[i]),
      folder,
      "모든 산업의 기간이 같아야 합니다",
    );
    check(s.points.every((p) => Number.isFinite(p.value)), folder, "숫자가 아닌 값이 있습니다");
  }
  check(
    periods.every((p, i) => PERIOD.test(p) && (i === 0 || periods[i - 1] < p)),
    folder,
    "기간은 2026-Q3 형식이고 오래된 순서여야 합니다",
  );
  return d;
}

const readJson = (file: string): unknown => JSON.parse(fs.readFileSync(file, "utf8"));

/** sources 아래 폴더를 모두 읽습니다. 폴더를 추가하면 다음 빌드부터 화면에 나타납니다. */
export function loadSources(root = path.join(process.cwd(), "sources")) {
  const industries = readJson(path.join(root, "industries.json")) as Industry[];
  const industryIds = industries.map((i) => i.id);

  const manifests: Manifest[] = [];
  const axes: AxisSource[] = [];
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const dir = path.join(root, entry.name);
    const manifest = parseManifest(readJson(path.join(dir, "manifest.json")), entry.name);
    manifests.push(manifest);
    const collected = fs.existsSync(path.join(dir, "data.json"));
    check(
      !collected || manifest.sensitivity === "public",
      entry.name,
      "공개 데이터가 아닌 모듈의 data.json은 이 저장소에 둘 수 없습니다",
    );
    if (manifest.status === "active" && manifest.axis) {
      const file = collected ? "data.json" : "demo.json";
      axes.push({
        id: manifest.id,
        provider: manifest.provider,
        spec: manifest.axis,
        data: parseAxisData(readJson(path.join(dir, file)), entry.name, industryIds, file),
      });
    }
  }
  manifests.sort((a, b) => a.phase - b.phase || a.id.localeCompare(b.id));
  axes.sort((a, b) => a.id.localeCompare(b.id));
  return { industries, manifests, axes };
}
