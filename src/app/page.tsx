import Link from "next/link";
import { Answer } from "../components/Answer.tsx";
import { SyntheticNotice } from "../components/SyntheticNotice.tsx";
import { longPeriod } from "../lib/format.ts";
import { isScored } from "../lib/score.ts";
import { loadSources } from "../lib/sources.ts";

// 빌드할 때 sources 폴더를 읽어 정적 페이지로 만듭니다.
export const dynamic = "force-static";

export default function Page() {
  const { industries, manifests, axes } = loadSources();
  const scored = axes.filter(isScored);
  const planned = manifests.filter((m) => m.status === "planned");
  return (
    <div className="stack">
      <SyntheticNotice axes={axes} />
      <Answer industries={industries} axes={scored} />

      <section className="card">
        <h2>이 답을 읽을 때</h2>
        <ul className="plain-list">
          <li>나와 잘 맞는 산업이라는 뜻은 아닙니다. 아직 내 데이터는 들어 있지 않습니다.</li>
          {scored.map((axis) => (
            <li key={axis.id}>{axis.spec.plain.caution}</li>
          ))}
        </ul>
        <p className="sub">
          {scored
            .map(({ spec, data }) => `${spec.label}: ${longPeriod(data.series[0].points.at(-1)!.period)}까지`)
            .join(", ")}
          . <Link href="/evidence">숫자의 근거 보기</Link>
        </p>
      </section>

      <section className="card">
        <h2>앞으로 답할 질문</h2>
        <ul className="plain-list">
          {planned.map((m) => (
            <li key={m.id}>
              {m.question}? <span className="sub">{m.title}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
