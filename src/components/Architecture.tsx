type Box = { tool: string; role: string; here?: boolean };
type Lane = { title: string; live: boolean; note: string; steps: { title: string; boxes: Box[] }[] };

const LANES: Lane[] = [
  {
    title: "산업 데이터",
    live: true,
    note: "공개 통계입니다. 이 사이트의 모든 숫자가 이 길로 옵니다.",
    steps: [
      {
        title: "가져오는 곳",
        boxes: [
          { tool: "KOSIS 국가통계포털", role: "한국은행 성장률, 고용노동부 빈 일자리" },
          { tool: "OpenDART 전자공시", role: "대표 기업의 매출" },
        ],
      },
      { title: "수집", boxes: [{ tool: "GitHub Actions", role: "매주 한 번 자동으로 받아 계산" }] },
      { title: "저장", boxes: [{ tool: "GitHub 저장소", role: "최신 값을 파일(data.json)로 보관" }] },
      {
        title: "보여 주기와 분석",
        boxes: [
          { tool: "Vercel", role: "지금 보고 있는 이 사이트", here: true },
          { tool: "Databricks", role: "지난 값까지 쌓아 두고 결론을 검증" },
        ],
      },
    ],
  },
  {
    title: "내 지원 이력",
    live: false,
    note: "개인정보라서 이 공개 사이트에는 나오지 않습니다.",
    steps: [
      { title: "가져오는 곳", boxes: [{ tool: "메일함", role: "지원 완료와 전형 결과 메일" }] },
      { title: "수집", boxes: [{ tool: "내 PC", role: "회사, 직무, 날짜, 결과만 뽑기" }] },
      { title: "저장", boxes: [{ tool: "Salesforce", role: "지원한 회사와 전형 단계 관리" }] },
      { title: "보여 주기와 분석", boxes: [{ tool: "비공개 사이트", role: "산업별 통과율을 나만 보기" }] },
    ],
  },
];

const TOOLS = [
  {
    name: "GitHub",
    job: "매주 통계를 받아 파일로 저장합니다. 수집과 저장을 모두 맡습니다.",
    now: "사용 중",
  },
  {
    name: "Databricks",
    job: "매주 일요일에 값을 쌓아, 통계가 나중에 고쳐졌는지와 기준을 바꿔도 1위가 같은지 확인합니다.",
    now: "사용 중. 분석 결과는 아직 이 사이트에 나오지 않음",
  },
  {
    name: "Salesforce",
    job: "지원한 회사와 서류, 면접, 합격 단계를 영업 관리처럼 기록합니다.",
    now: "기록할 틀만 설치함. 지원 내역은 아직 넣지 않음",
  },
  {
    name: "Agentforce",
    job: "Salesforce에 있는 AI 에이전트 기능입니다.",
    now: "아직 쓰지 않음",
  },
  { name: "Vercel", job: "저장소의 파일이 바뀌면 이 사이트를 새로 만들어 공개합니다.", now: "사용 중" },
  { name: "내 PC", job: "메일처럼 민감한 원문을 다루는 유일한 곳입니다.", now: "준비 중" },
];

export function Architecture() {
  return (
    <>
      {LANES.map((lane) => (
        <section className={lane.live ? "card lane" : "card lane planned"} key={lane.title}>
          <h2>
            {lane.title} <span className="tag">{lane.live ? "사용 중" : "준비 중"}</span>
          </h2>
          <p className="sub">{lane.note}</p>
          <ol className="flow">
            {lane.steps.map((step, i) => (
              <li key={step.title}>
                <h3>
                  {i + 1}. {step.title}
                </h3>
                <div className="boxes">
                  {step.boxes.map((box) => (
                    <div className={box.here ? "box here" : "box"} key={box.tool}>
                      <strong>{box.tool}</strong>
                      <span className="sub">{box.role}</span>
                    </div>
                  ))}
                </div>
              </li>
            ))}
          </ol>
        </section>
      ))}

      <section className="card" aria-labelledby="tools-title">
        <h2 id="tools-title">도구마다 맡은 일</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">도구</th>
                <th scope="col">하는 일</th>
                <th scope="col">지금 상태</th>
              </tr>
            </thead>
            <tbody>
              {TOOLS.map((tool) => (
                <tr key={tool.name}>
                  <th scope="row">{tool.name}</th>
                  <td>{tool.job}</td>
                  <td>{tool.now}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
