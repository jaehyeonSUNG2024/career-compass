import type { Metadata } from "next";
import { ScoreTable } from "../../components/ScoreTable.tsx";
import { SyntheticNotice } from "../../components/SyntheticNotice.tsx";
import { TrendChart } from "../../components/TrendChart.tsx";
import { isScored } from "../../lib/score.ts";
import { loadSources } from "../../lib/sources.ts";

export const dynamic = "force-static";
export const metadata: Metadata = { title: "숫자의 근거" };

export default function Page() {
  const { industries, axes } = loadSources();
  const ordered = [...axes.filter(isScored), ...axes.filter((a) => !isScored(a))];
  return (
    <div className="stack">
      <header>
        <h1>숫자의 근거</h1>
        <p className="lead">첫 화면의 순위가 어떤 숫자에서 나왔는지 보여 줍니다.</p>
      </header>
      <SyntheticNotice axes={axes} />
      <ScoreTable industries={industries} axes={axes} />
      <div className="charts">
        {ordered.map((axis) => (
          <TrendChart key={axis.id} axis={axis} industries={industries} />
        ))}
      </div>
    </div>
  );
}
