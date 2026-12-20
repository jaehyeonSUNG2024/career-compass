export type Industry = { id: string; name: string; shortName: string };

export type Sensitivity = "public" | "medium" | "high" | "very-high";
export type LinkKey = "company" | "industry" | "skill" | "date";

export type Scale = { min: number; max: number };

/**
 * 첫 화면에서 점수 대신 보여 주는 쉬운 말. {value} 자리에 값 × multiply가 들어갑니다.
 * caution은 이 값만 보고 하기 쉬운 오해를 막는 한 문장입니다.
 */
export type AxisPlain = {
  text: string;
  textNegative?: string;
  multiply: number;
  digits: number;
  caution: string;
};

/**
 * 산업을 비교하는 축. scale은 원래 값을 0~100점으로 바꾸는 고정 범위이고,
 * null이면 추이만 보여주고 점수에는 쓰지 않는 참고 지표입니다.
 * sample은 값의 근거가 되는 규모(기업 수, 근로자 수 등)이고 minSample보다 작으면 판단을 보류합니다.
 * note는 이 지표로 말할 수 없는 것을 화면에 밝히는 문장입니다.
 */
export type AxisSpec = {
  label: string;
  metric: string;
  unit: string;
  scale: Scale | null;
  minSample: number;
  sampleLabel: string;
  sampleUnit: string;
  note: string;
  /** 점수에 쓰는 축에는 꼭 있어야 합니다. */
  plain: AxisPlain | null;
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
/** demo.json은 synthetic: true, 수집기가 만드는 data.json은 synthetic: false와 수집일을 가집니다. */
export type AxisData =
  | { synthetic: true; series: AxisSeries[] }
  | { synthetic: false; retrievedAt: string; series: AxisSeries[] };

export type AxisSource = { id: string; provider: string; spec: AxisSpec; data: AxisData };
/** 점수에 쓰는 축. 참고 지표가 점수 계산에 섞이지 않도록 타입으로 구분합니다. */
export type ScoredAxis = AxisSource & { spec: { scale: Scale; plain: AxisPlain } };

/** 축 id -> 0~100 가중치 */
export type Weights = Record<string, number>;

export type AxisScore = {
  axisId: string;
  value: number | null;
  score: number | null;
  sampleSize: number;
};

export type IndustryScore = { industry: Industry; axes: AxisScore[]; total: number | null };
