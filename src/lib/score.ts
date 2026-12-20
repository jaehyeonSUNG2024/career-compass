import type {
  AxisScore,
  AxisSource,
  Industry,
  IndustryScore,
  Point,
  Scale,
  ScoredAxis,
  Weights,
} from "./types.ts";

/** 1위와 2위가 이 점수보다 가까우면 우열을 말하지 않습니다. */
export const CLOSE_MARGIN = 5;

const RECENT_PERIODS = 4;

export function isScored(axis: AxisSource): axis is ScoredAxis {
  return axis.spec.scale !== null;
}

/** 한 분기의 튀는 값에 흔들리지 않도록 최근 4개 분기를 평균합니다. */
export function recentAverage(points: Point[]): number | null {
  const recent = points.slice(-RECENT_PERIODS);
  if (recent.length === 0) return null;
  return recent.reduce((sum, p) => sum + p.value, 0) / recent.length;
}

export function toScore(value: number, scale: Scale): number {
  const ratio = (value - scale.min) / (scale.max - scale.min);
  return Math.min(1, Math.max(0, ratio)) * 100;
}

/** 기준 규모에 못 미치면 점수도 추이도 보여주지 않습니다. */
export function enoughSample(axis: AxisSource, sampleSize: number): boolean {
  return sampleSize >= axis.spec.minSample;
}

function scoreAxis(axis: ScoredAxis, industryId: string): AxisScore {
  const series = axis.data.series.find((s) => s.industry === industryId);
  const value = series ? recentAverage(series.points) : null;
  const sampleSize = series?.sampleSize ?? 0;
  const usable = value !== null && enoughSample(axis, sampleSize);
  return {
    axisId: axis.id,
    value,
    score: usable ? toScore(value, axis.spec.scale) : null,
    sampleSize,
  };
}

/**
 * 가중 평균으로 종합 점수를 냅니다. 가중치가 있는 축 중 하나라도 값을 쓸 수 없으면
 * 다른 산업과 같은 기준으로 비교할 수 없으므로 total을 null(판단 보류)로 둡니다.
 */
export function scoreIndustries(
  industries: Industry[],
  axes: ScoredAxis[],
  weights: Weights,
): IndustryScore[] {
  return industries.map((industry) => {
    const axisScores = axes.map((axis) => scoreAxis(axis, industry.id));
    let weighted = 0;
    let weightSum = 0;
    let complete = true;
    for (const a of axisScores) {
      const weight = weights[a.axisId] ?? 0;
      if (weight <= 0) continue;
      if (a.score === null) {
        complete = false;
        continue;
      }
      weighted += a.score * weight;
      weightSum += weight;
    }
    const total = complete && weightSum > 0 ? Math.round(weighted / weightSum) : null;
    return { industry, axes: axisScores, total };
  });
}

export function rank(scores: IndustryScore[]): IndustryScore[] {
  return [...scores].sort((a, b) => (b.total ?? -1) - (a.total ?? -1));
}

export type Verdict =
  | { kind: "no-weights" }
  | { kind: "hold" }
  | { kind: "close"; first: IndustryScore; second: IndustryScore; gap: number }
  | { kind: "lead"; first: IndustryScore; second: IndustryScore; gap: number };

export function judge(scores: IndustryScore[], weights: Weights): Verdict {
  if (!Object.values(weights).some((w) => w > 0)) return { kind: "no-weights" };
  const [first, second] = rank(scores).filter((s) => s.total !== null);
  if (!first || !second) return { kind: "hold" };
  const gap = first.total! - second.total!;
  return { kind: gap < CLOSE_MARGIN ? "close" : "lead", first, second, gap };
}
