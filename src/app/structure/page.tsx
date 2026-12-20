import type { Metadata } from "next";
import { Architecture } from "../../components/Architecture.tsx";
import { ModuleTable } from "../../components/ModuleTable.tsx";
import { loadSources } from "../../lib/sources.ts";

export const dynamic = "force-static";
export const metadata: Metadata = { title: "구조도" };

export default function Page() {
  const { manifests, axes } = loadSources();
  return (
    <div className="stack">
      <header>
        <h1>구조도</h1>
        <p className="lead">데이터가 어디서 와서, 어디에 저장되고, 어떻게 화면에 나오는지 보여 줍니다.</p>
      </header>
      <Architecture />
      <ModuleTable manifests={manifests} axes={axes} />
    </div>
  );
}
