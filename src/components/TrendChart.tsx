"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { seriesColor } from "../lib/colors.ts";
import { formatValue, longPeriod, niceTicks, shortPeriod } from "../lib/format.ts";
import { enoughSample, isScored } from "../lib/score.ts";
import type { AxisSource, Industry } from "../lib/types.ts";

const HEIGHT = 240;
const TOP = 12;
const BOTTOM = 28;
const LEFT = 44;
const LABEL_WIDTH = 84;
const LABEL_GAP = 16;
/** 가운데 정렬된 마지막 분기 글자가 잘리지 않을 만큼의 오른쪽 여백 */
const TICK_OVERHANG = 24;
const MIN_WIDTH_FOR_LABELS = 400;

export function TrendChart({ axis, industries }: { axis: AxisSource; industries: Industry[] }) {
  const frame = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(480);
  const [active, setActive] = useState<number | null>(null);

  useEffect(() => {
    const element = frame.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const { label, metric, unit, minSample, sampleLabel, sampleUnit } = axis.spec;
  const title = isScored(axis) ? `${label} 추이` : `${label} 추이 (참고, 점수 제외)`;
  const lines = industries.flatMap((industry) => {
    const series = axis.data.series.find((s) => s.industry === industry.id);
    return series && enoughSample(axis, series.sampleSize)
      ? [{ industry, points: series.points, color: seriesColor(industries, industry.id) }]
      : [];
  });
  const heldNames = industries
    .filter((industry) => !lines.some((l) => l.industry.id === industry.id))
    .map((industry) => industry.name);
  const heldNote = heldNames.length > 0 && (
    <p className="sub">
      {heldNames.join(", ")}: {sampleLabel} {minSample.toLocaleString("ko-KR")}
      {sampleUnit} 기준에 못 미쳐 그래프에서 뺐습니다.
    </p>
  );
  if (lines.length === 0) {
    return (
      <section className="card">
        <h2>{title}</h2>
        {heldNote}
      </section>
    );
  }
  const periods = lines[0].points.map((p) => p.period);
  const last = periods.length - 1;

  const values = lines.flatMap((l) => l.points.map((p) => p.value));
  const ticks = niceTicks(Math.min(0, ...values), Math.max(0, ...values));
  const low = ticks[0];
  const high = ticks[ticks.length - 1];
  const y = (value: number) =>
    TOP + ((high - value) / (high - low)) * (HEIGHT - TOP - BOTTOM);

  // 선 끝 이름은 서로 떨어져 있고 폭이 충분할 때만 붙입니다. 범례는 항상 있습니다.
  const ends = lines.map((l) => y(l.points[last].value)).sort((a, b) => a - b);
  const labelsFit =
    width >= MIN_WIDTH_FOR_LABELS && ends.every((e, i) => i === 0 || e - ends[i - 1] >= LABEL_GAP);

  const plotWidth = Math.max(1, width - LEFT - (labelsFit ? LABEL_WIDTH : TICK_OVERHANG));
  const step = last > 0 ? plotWidth / last : 0;
  const x = (index: number) => LEFT + index * step;
  const tickEvery = step > 0 ? Math.ceil(48 / step) : 1;

  const onPointerMove = (event: PointerEvent<SVGSVGElement>) => {
    const left = event.currentTarget.getBoundingClientRect().left;
    const index = step > 0 ? Math.round((event.clientX - left - LEFT) / step) : 0;
    setActive(Math.min(last, Math.max(0, index)));
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const move = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!move) return;
    event.preventDefault();
    setActive(Math.min(last, Math.max(0, (active ?? last) + move)));
  };

  return (
    <section className="card">
      <h2>{title}</h2>
      <p className="sub">
        {metric} ({unit}).{" "}
        {axis.data.synthetic
          ? `가상 데이터, 실제 출처 예정: ${axis.provider}`
          : `출처: ${axis.provider}, ${axis.data.retrievedAt} 수집`}
      </p>
      <p className="sub">{axis.spec.note}</p>
      {heldNote}
      <ul className="legend">
        {lines.map((l) => (
          <li key={l.industry.id}>
            <span className="line-key" style={{ background: l.color }} />
            {l.industry.name}
          </li>
        ))}
      </ul>

      <div className="plot" ref={frame}>
        <svg
          height={HEIGHT}
          role="img"
          aria-label={`${label} 추이 차트. 좌우 화살표 키로 분기를 옮길 수 있고, 아래 표에 같은 값이 있습니다.`}
          tabIndex={0}
          onPointerMove={onPointerMove}
          onPointerLeave={() => setActive(null)}
          onFocus={() => setActive(last)}
          onBlur={() => setActive(null)}
          onKeyDown={onKeyDown}
        >
          {ticks.map((tick) => (
            <g key={tick}>
              <line
                x1={LEFT}
                x2={LEFT + plotWidth}
                y1={y(tick)}
                y2={y(tick)}
                stroke={tick === 0 ? "var(--axis)" : "var(--grid)"}
              />
              <text x={LEFT - 8} y={y(tick)} dy="0.32em" textAnchor="end">
                {tick}
              </text>
            </g>
          ))}
          {periods.map(
            (period, i) =>
              (last - i) % tickEvery === 0 && (
                <text key={period} x={x(i)} y={HEIGHT - 8} textAnchor="middle">
                  {shortPeriod(period)}
                </text>
              ),
          )}
          {active !== null && (
            <line x1={x(active)} x2={x(active)} y1={TOP} y2={HEIGHT - BOTTOM} stroke="var(--axis)" />
          )}
          {lines.map((l) => (
            <polyline
              key={l.industry.id}
              points={l.points.map((p, i) => `${x(i)},${y(p.value)}`).join(" ")}
              fill="none"
              stroke={l.color}
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          ))}
          {lines.map((l) => {
            const index = active ?? last;
            return (
              <circle
                key={l.industry.id}
                cx={x(index)}
                cy={y(l.points[index].value)}
                r={4}
                fill={l.color}
                stroke="var(--surface)"
                strokeWidth={2}
                paintOrder="stroke"
              />
            );
          })}
          {labelsFit &&
            lines.map((l) => (
              <text key={l.industry.id} x={x(last) + 10} y={y(l.points[last].value)} dy="0.32em">
                {l.industry.shortName}
              </text>
            ))}
        </svg>

        {active !== null && (
          <div
            className="tooltip"
            style={{
              top: TOP,
              left: x(active),
              transform: active > last / 2 ? "translateX(calc(-100% - 12px))" : "translateX(12px)",
            }}
          >
            {longPeriod(periods[active])}
            {lines.map((l) => (
              <div className="row" key={l.industry.id}>
                <span className="line-key" style={{ background: l.color }} />
                <strong>{formatValue(l.points[active].value, unit)}</strong>
                {l.industry.shortName}
              </div>
            ))}
          </div>
        )}
      </div>

      <details>
        <summary>표로 보기</summary>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">분기</th>
                {lines.map((l) => (
                  <th scope="col" className="num" key={l.industry.id}>
                    {l.industry.shortName}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {periods.map((period, i) => (
                <tr key={period}>
                  <th scope="row">{longPeriod(period)}</th>
                  {lines.map((l) => (
                    <td className="num" key={l.industry.id}>
                      {formatValue(l.points[i].value, unit)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
