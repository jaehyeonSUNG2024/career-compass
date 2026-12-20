import { CLOSE_MARGIN } from "./score.ts";
import type { AxisPlain, IndustryScore, ScoredAxis } from "./types.ts";

/** 산업 하나를 축 하나로 본 결과를 쉬운 말로 바꾼 것. share는 가장 큰 값을 1로 본 막대 길이입니다. */
export type Fact = { axisId: string; label: string; text: string; place: number | null; share: number };

const shownValue = (value: number, plain: AxisPlain) =>
  Number((value * plain.multiply).toFixed(plain.digits));

export function plainText(value: number, plain: AxisPlain): string {
  const shown = shownValue(value, plain);
  const text = shown < 0 && plain.textNegative ? plain.textNegative : plain.text;
  return text.replace("{value}", Math.abs(shown).toFixed(plain.digits));
}

/** 화면에 같은 숫자로 보이면 같은 순위로 봅니다. 자료가 부족한 산업은 순위에서 뺍니다. */
export function factsFor(target: IndustryScore, scores: IndustryScore[], axes: ScoredAxis[]): Fact[] {
  return axes.map((axis, i) => {
    const { plain } = axis.spec;
    const shown = (s: IndustryScore) => {
      const { value, score } = s.axes[i];
      return value === null || score === null ? null : shownValue(value, plain);
    };
    const mine = shown(target);
    const base = { axisId: axis.id, label: axis.spec.label };
    if (mine === null) return { ...base, text: "자료 부족", place: null, share: 0 };
    const all = scores.map(shown).filter((v) => v !== null);
    const top = Math.max(...all);
    return {
      ...base,
      text: plainText(target.axes[i].value!, plain),
      place: all.filter((v) => v > mine).length + 1,
      share: top > 0 ? Math.max(0, mine) / top : 0,
    };
  });
}

/** 점수순으로 정렬된 산업의 순위. 앞선 산업과 점수 차이가 작으면 공동 순위로 묶습니다. */
export function places(ranked: IndustryScore[]): { place: number | null; tied: boolean }[] {
  const found: (number | null)[] = [];
  let leader = 0;
  ranked.forEach(({ total }, i) => {
    if (total === null) return found.push(null);
    if (i > 0 && ranked[leader].total! - total >= CLOSE_MARGIN) leader = i;
    return found.push(leader + 1);
  });
  return found.map((place) => ({
    place,
    tied: place !== null && found.filter((p) => p === place).length > 1,
  }));
}
