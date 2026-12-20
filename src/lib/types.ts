export type Industry = { id: string; name: string; shortName: string };

export type Sensitivity = "public" | "medium" | "high" | "very-high";
export type LinkKey = "company" | "industry" | "skill" | "date";

/** 산업을 비교하는 축. scale은 원래 값을 0~100점으로 바꾸는 고정 범위입니다. */
export type AxisSpec = {
  label: string;
  metric: string;
  unit: string;
  scale: { min: number; max: number };
  minSample: number;
  sampleLabel: string;
};

export type Manifest = {
  id: string;
  title: string;
  question: string;
  status: "active" | "planned";
  phase: number;
  provider: string;
  schedule: string;
  sensitivity: Sensitivity;
  links: LinkKey[];
  axis: AxisSpec | null;
};

export type Point = { period: string; value: number };
export type AxisSeries = { industry: string; sampleSize: number; points: Point[] };
export type AxisData = { synthetic: true; series: AxisSeries[] };

export type AxisSource = { id: string; provider: string; spec: AxisSpec; data: AxisData };

/** 축 id -> 0~100 가중치 */
export type Weights = Record<string, number>;

export type AxisScore = {
  axisId: string;
  value: number | null;
  score: number | null;
  sampleSize: number;
};

export type IndustryScore = { industry: Industry; axes: AxisScore[]; total: number | null };
