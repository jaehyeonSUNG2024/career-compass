import { isScored } from "../lib/score.ts";
import type { AxisSource } from "../lib/types.ts";

/** 가상 값이 실제 통계로 읽히지 않도록, 하나라도 섞이면 숫자가 있는 페이지 맨 위에 밝힙니다. */
export function SyntheticNotice({ axes }: { axes: AxisSource[] }) {
  const synthetic = axes.filter((a) => a.data.synthetic);
  if (synthetic.length === 0) return null;
  if (synthetic.length === axes.length) {
    return (
      <p className="notice" role="note">
        <strong>가상 데이터 데모입니다.</strong> 화면의 모든 수치는 기능을 보여주려고 만든 값이며 실제 산업
        통계가 아닙니다.
      </p>
    );
  }
  return (
    <p className="notice" role="note">
      <strong>{synthetic.map((a) => a.spec.label).join(", ")} 지표는 아직 가상 데이터입니다.</strong>{" "}
      {synthetic.some(isScored)
        ? "순위에도 가상 값이 섞여 있으니 판단에 쓰지 마세요."
        : "순위에는 들어가지 않습니다."}
    </p>
  );
}
