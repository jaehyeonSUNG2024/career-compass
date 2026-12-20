import { isScored } from "../lib/score.ts";
import type { AxisSource, Manifest, Sensitivity } from "../lib/types.ts";

const SENSITIVITY_LABEL: Record<Sensitivity, string> = {
  public: "공개",
  medium: "보통",
  high: "높음",
  "very-high": "매우 높음",
};

export function ModuleTable({ manifests, axes }: { manifests: Manifest[]; axes: AxisSource[] }) {
  const status = (m: Manifest) => {
    const axis = axes.find((a) => a.id === m.id);
    if (!axis) return `${m.phase}단계 예정`;
    const kind = axis.data.synthetic ? "가상 데이터" : `실제 데이터 (${axis.data.retrievedAt})`;
    return isScored(axis) ? kind : `${kind}, 참고용`;
  };
  return (
    <section className="card" style={{ marginTop: 16 }} aria-labelledby="modules-title">
      <h2 id="modules-title">데이터 모듈</h2>
      <p className="sub">
        민감도가 높은 데이터는 내 PC에서 가공한 결과만 비공개 사이트에 올리고, 이 데모에는 넣지 않습니다.
      </p>
      <div className="table-wrap" style={{ marginTop: 12 }}>
        <table className="modules">
          <thead>
            <tr>
              <th scope="col">모듈</th>
              <th scope="col">답하는 질문</th>
              <th scope="col">출처</th>
              <th scope="col">민감도</th>
              <th scope="col">상태</th>
            </tr>
          </thead>
          <tbody>
            {manifests.map((m) => (
              <tr key={m.id}>
                <th scope="row">{m.title}</th>
                <td>{m.question}</td>
                <td>{m.provider}</td>
                <td>{SENSITIVITY_LABEL[m.sensitivity]}</td>
                <td>{status(m)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
