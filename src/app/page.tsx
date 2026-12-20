import { Compass } from "../components/Compass.tsx";
import { ModuleTable } from "../components/ModuleTable.tsx";
import { isScored } from "../lib/score.ts";
import { loadSources } from "../lib/sources.ts";

// 빌드할 때 sources 폴더를 읽어 정적 페이지로 만듭니다.
export const dynamic = "force-static";

export default function Page() {
  const { industries, manifests, axes } = loadSources();
  const synthetic = axes.filter((a) => a.data.synthetic);
  return (
    <main>
      <header className="page-head">
        <h1>커리어 나침반</h1>
        <p>어떤 산업으로 갈지, 지표를 나란히 놓고 비교합니다.</p>
      </header>
      {synthetic.length === axes.length ? (
        <p className="notice" role="note">
          <strong>가상 데이터 데모입니다.</strong> 화면의 모든 수치는 기능을 보여주려고 만든 값이며 실제 산업
          통계가 아닙니다.
        </p>
      ) : (
        synthetic.length > 0 && (
          <p className="notice" role="note">
            <strong>
              {synthetic.map((a) => a.spec.label).join(", ")} 지표는 아직 가상 데이터입니다.
            </strong>{" "}
            {synthetic.some(isScored)
              ? "종합 점수에도 가상 값이 섞여 있으니 판단에 쓰지 마세요."
              : "종합 점수에는 들어가지 않습니다."}
          </p>
        )
      )}
      <Compass industries={industries} axes={axes} />
      <ModuleTable manifests={manifests} axes={axes} />
      <footer>커리어 판단을 돕는 참고 화면이며 투자 권유가 아닙니다.</footer>
    </main>
  );
}
