"use client";

import { useState } from "react";
import { seriesColor } from "../lib/colors.ts";
import { factsFor, places } from "../lib/explain.ts";
import { judge, rank, scoreIndustries } from "../lib/score.ts";
import type { Industry, ScoredAxis, Weights } from "../lib/types.ts";

const ALL = "all";

/** 첫 화면. 질문, 답, 이유 순서로 보여 주고 점수는 근거 페이지에만 둡니다. */
export function Answer({ industries, axes }: { industries: Industry[]; axes: ScoredAxis[] }) {
  const [focus, setFocus] = useState(ALL);
  const used = (id: string) => focus === ALL || focus === id;
  const weights: Weights = Object.fromEntries(axes.map((a) => [a.id, used(a.id) ? 1 : 0]));

  const scores = rank(scoreIndustries(industries, axes, weights));
  const standings = places(scores);
  const leaders = scores.filter((_, i) => standings[i].place === 1);
  const verdict = judge(scores, weights);
  const reason = factsFor(scores[0], scores, axes)
    .filter((fact) => used(fact.axisId) && fact.place !== null)
    .map((fact) => `${fact.label} ${fact.place}위`)
    .join(", ");

  return (
    <>
      <section className="answer" aria-live="polite">
        {verdict.kind === "lead" ? (
          <>
            <p>{industries.length}개 산업 중 지금 가장 유리한 곳</p>
            <h1>{verdict.first.industry.name}</h1>
            <p>{reason}</p>
          </>
        ) : verdict.kind === "close" ? (
          <>
            <p>앞선 산업끼리 차이가 거의 없습니다</p>
            <h1>{leaders.map((s) => s.industry.name).join(", ")}</h1>
          </>
        ) : (
          <>
            <p>지금 가장 유리한 산업</p>
            <h1>자료가 부족해 아직 답할 수 없습니다</h1>
          </>
        )}
      </section>

      <fieldset className="choices">
        <legend>무엇을 기준으로 볼까요?</legend>
        {[{ id: ALL, label: "모두 똑같이" }, ...axes.map((a) => ({ id: a.id, label: `${a.spec.label}만` }))].map(
          (choice) => (
            <label key={choice.id}>
              <input
                type="radio"
                name="focus"
                checked={focus === choice.id}
                onChange={() => setFocus(choice.id)}
              />
              {choice.label}
            </label>
          ),
        )}
      </fieldset>

      <ol className="ranking">
        {scores.map((score, i) => {
          const { place, tied } = standings[i];
          return (
            <li className="card" key={score.industry.id}>
              <h2>
                <span className="place">{place === null ? "보류" : `${tied ? "공동 " : ""}${place}위`}</span>
                {score.industry.name}
              </h2>
              <dl>
                {factsFor(score, scores, axes).map((fact) => (
                  <div className={used(fact.axisId) ? "fact" : "fact unused"} key={fact.axisId}>
                    <dt>{fact.label}</dt>
                    <dd>
                      <span className="meter" aria-hidden="true">
                        <span
                          style={{
                            width: `${fact.share * 100}%`,
                            background: seriesColor(industries, score.industry.id),
                          }}
                        />
                      </span>
                      <span className="fact-text">{fact.text}</span>
                    </dd>
                  </div>
                ))}
              </dl>
            </li>
          );
        })}
      </ol>
    </>
  );
}
