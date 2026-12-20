import { formatValue } from "../lib/format.ts";
import { CLOSE_MARGIN, isScored, rank, scoreIndustries } from "../lib/score.ts";
import type { AxisSource, Industry } from "../lib/types.ts";

/** 기준을 모두 똑같이 볼 때의 점수와 계산 방법 */
export function ScoreTable({ industries, axes: allAxes }: { industries: Industry[]; axes: AxisSource[] }) {
  const axes = allAxes.filter(isScored);
  const references = allAxes.filter((a) => !isScored(a));
  const weights = Object.fromEntries(axes.map((a) => [a.id, 1]));
  const scores = rank(scoreIndustries(industries, axes, weights));
  return (
    <section className="card" aria-labelledby="score-title">
      <h2 id="score-title">순위를 정한 점수</h2>
      <p className="sub">단위가 다른 숫자를 비교하려고 0~100점으로 바꾼 값입니다.</p>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th scope="col">산업</th>
              {axes.map((axis) => (
                <th scope="col" className="num" key={axis.id}>
                  {axis.spec.label}
                </th>
              ))}
              <th scope="col" className="num">
                평균
              </th>
            </tr>
          </thead>
          <tbody>
            {scores.map(({ industry, axes: axisScores, total }) => (
              <tr key={industry.id}>
                <th scope="row">{industry.name}</th>
                {axes.map((axis, i) => {
                  const { value, score, sampleSize } = axisScores[i];
                  return (
                    <td className="num" key={axis.id}>
                      {score === null ? "보류" : `${Math.round(score)}점`}
                      <div className="sub">
                        {value === null ? "값 없음" : formatValue(value, axis.spec.unit)} · {axis.spec.sampleLabel}{" "}
                        {sampleSize.toLocaleString("ko-KR")}
                        {axis.spec.sampleUnit}
                      </div>
                    </td>
                  );
                })}
                <td className="num">
                  <strong>{total === null ? "보류" : `${total}점`}</strong>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h3>계산 방법</h3>
      <ul className="plain-list">
        {axes.map((axis) => (
          <li key={axis.id}>
            {axis.spec.label}: {axis.spec.metric}의 최근 4개 분기 평균을 {axis.spec.scale.min}
            {axis.spec.unit}는 0점, {axis.spec.scale.max}
            {axis.spec.unit}는 100점으로 환산합니다. {axis.spec.sampleLabel}{" "}
            {axis.spec.minSample.toLocaleString("ko-KR")}
            {axis.spec.sampleUnit} 미만이면 보류합니다.
          </li>
        ))}
        {references.map((axis) => (
          <li key={axis.id}>{axis.spec.label}: 참고용이라 점수에 넣지 않습니다.</li>
        ))}
        <li>점수 차이가 {CLOSE_MARGIN}점 미만이면 우열을 말하지 않고 공동 순위로 둡니다.</li>
      </ul>
    </section>
  );
}
