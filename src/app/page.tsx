import { Compass } from "../components/Compass.tsx";
import { ModuleTable } from "../components/ModuleTable.tsx";
import { loadSources } from "../lib/sources.ts";

// 빌드할 때 sources 폴더를 읽어 정적 페이지로 만듭니다.
export const dynamic = "force-static";

export default function Page() {
  const { industries, manifests, axes } = loadSources();
  return (
    <main>
      <header className="page-head">
        <h1>커리어 나침반</h1>
        <p>어떤 산업으로 갈지, 지표를 나란히 놓고 비교합니다.</p>
      </header>
      <p className="notice" role="note">
        <strong>가상 데이터 데모입니다.</strong> 화면의 모든 수치는 기능을 보여주려고 만든 값이며 실제 산업
        통계가 아닙니다.
      </p>
      <Compass industries={industries} axes={axes} />
      <ModuleTable manifests={manifests} />
      <footer>커리어 판단을 돕는 참고 화면이며 투자 권유가 아닙니다.</footer>
    </main>
  );
}
