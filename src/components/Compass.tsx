"use client";

import { useState } from "react";
import { seriesColor } from "../lib/colors.ts";
import { formatValue } from "../lib/format.ts";
import {
  CLOSE_MARGIN,
  isScored,
  judge,
  rank,
  scoreIndustries,
  type Verdict,
} from "../lib/score.ts";
import type { AxisSource, Industry, Weights } from "../lib/types.ts";
import { TrendChart } from "./TrendChart.tsx";

const DEFAULT_WEIGHT = 50;

function verdictText(verdict: Verdict): string {
  switch (verdict.kind) {
    case "no-weights":
      return "가중치를 하나 이상 올려 주세요";
    case "hold":
      return "판단 보류: 비교할 자료가 부족합니다";
    case "close":
      return `${verdict.first.industry.name}, ${verdict.second.industry.name}: ${verdict.gap}점 차이라 우열을 말하기 어렵습니다`;
    case "lead":
      return `1위 ${verdict.first.industry.name}, 2위와 ${verdict.gap}점 차이`;
  }
}

type Props = { industries: Industry[]; axes: AxisSource[] };

export function Compass({ industries, axes: allAxes }: Props) {
  const axes = allAxes.filter(isScored);
  const references = allAxes.filter((a) => !isScored(a));
  const defaults: Weights = Object.fromEntries(axes.map((a) => [a.id, DEFAULT_WEIGHT]));
  const [weights, setWeights] = useState(defaults);

  const scores = rank(scoreIndustries(industries, axes, weights));
  const verdict = judge(scores, weights);
  const held = scores.filter((s) => s.total === null).map((s) => s.industry.name);
  const weightSum =Object.values(weights).reduce((sum, w) => sum + w, 0);
  const share = (id: string) => (weightSum > 0 ? Math.round((weights[id] / weightSum) * 100) : 0);
  const isDefault = axes.every((a) => weights[a.id] === DEFAULT_WEIGHT);

  return (
    <div className="stack">
      <section className="filters" aria-label="가중치 조절">
        {axes.map((axis) => (
          <label key={axis.id}>
            <span>
              {axis.spec.label} 가중치
              <output>{weights[axis.id]}</output>
            </span>
            <input
              type="range"
              min={0}
              max={100}
              step={10}
              value={weights[axis.id]}
              onChange={(e) => setWeights({ ...weights, [axis.id]: Number(e.target.value) })}
            />
          </label>
        ))}
        <button type="button" disabled={isDefault} onClick={() => setWeights(defaults)}>
          기본값으로
        </button>
      </section>

      <section className="card" aria-labelledby="compass-title">
        <h2 id="compass-title">산업 나침반</h2>
        <p className="verdict" aria-live="polite">
          {verdictText(verdict)}
        </p>
        {(verdict.kind === "lead" || verdict.kind === "close") && held.length > 0 && (
          <p className="sub">{held.join(", ")}: 자료가 부족해 이 비교에서 빠졌습니다.</p>
        )}

        <ul className="bars" aria-label="산업별 종합 점수">
          {scores.map(({ industry, axes: axisScores, total }) => (
            <li key={industry.id} tabIndex={0}>
              <span>{industry.name}</span>
              <span className="bar-track">
                {total === null ? (
                  <span className="sub">판단 보류</span>
                ) : (
                  <>
                    <span
                      className="bar"
                      style={{
                        width: `calc((100% - 40px) * ${total / 100})`,
                        background: seriesColor(industries, industry.id),
                      }}
                    />
                    <strong>{total}</strong>
                  </>
                )}
              </span>
              <span className="tooltip" role="presentation">
                {axes.map((axis, i) => {
                  const score = axisScores[i].score;
                  return (
                    <span className="row" key={axis.id}>
                      <strong>{score === null ? "자료 부족" : `${Math.round(score)}점`}</strong>
                      {axis.spec.label}, 비중 {share(axis.id)}%
                    </span>
                  );
                })}
              </span>
            </li>
          ))}
        </ul>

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
                  종합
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
                          {value === null ? "값 없음" : formatValue(value, axis.spec.unit)} ·{" "}
                          {axis.spec.sampleLabel} {sampleSize.toLocaleString("ko-KR")}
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

        <details>
          <summary>점수 계산 방법</summary>
          <ul>
            {axes.map((axis) => (
              <li key={axis.id}>
                {axis.spec.label}: {axis.spec.metric}의 최근 4개 분기 평균을{" "}
                {axis.spec.scale.min}
                {axis.spec.unit}는 0점, {axis.spec.scale.max}
                {axis.spec.unit}는 100점으로 환산합니다. {axis.spec.sampleLabel}{" "}
                {axis.spec.minSample.toLocaleString("ko-KR")}
                {axis.spec.sampleUnit} 미만이면 보류합니다.
              </li>
            ))}
            {references.map((axis) => (
              <li key={axis.id}>{axis.spec.label}: 참고용이라 점수에 넣지 않습니다.</li>
            ))}
            <li>종합 점수는 가중 평균이고, 1위와 2위가 {CLOSE_MARGIN}점 미만이면 우열을 말하지 않습니다.</li>
          </ul>
        </details>
      </section>

      <div className="charts">
        {[...axes, ...references].map((axis) => (
          <TrendChart key={axis.id} axis={axis} industries={industries} />
        ))}
      </div>
    </div>
  );
}
