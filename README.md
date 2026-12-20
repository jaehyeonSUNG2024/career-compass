# 커리어 나침반

산업 지표와 나의 데이터를 나란히 놓고 커리어 방향을 비교하는 대시보드입니다.

**모듈에 `data.json`이 없으면 화면의 수치는 가상 데이터이며 실제 산업 통계가 아닙니다.** 어느 축이 가상인지 화면에 표시됩니다.

## 실행

Node.js 22.18 이상이 필요합니다.

```powershell
npm install
npm run dev
```

브라우저에서 http://localhost:3000 을 엽니다.

| 명령 | 하는 일 |
|---|---|
| `npm test` | 점수 계산과 모듈 규격 검사 |
| `npm run typecheck` | 타입 검사 |
| `npm run build` | 배포용 빌드 |
| `npm run test:collect` | 수집기 계산 검사 (Python) |

## 실제 데이터 수집

Python 3.12 이상이 필요하고 추가 패키지는 없습니다. 인증키는 `.env.local`에 넣습니다. 이 파일은 Git에 올라가지 않습니다.

```text
DART_API_KEY=
KOSIS_API_KEY=
```

| 명령 | 하는 일 |
|---|---|
| `npm run collect:check` | `companies.json`의 종목코드, 공식 이름, 결산월 확인 |
| `npm run collect:gdp` | 산업별 실질 성장률을 계산해 `industry-gdp/data.json` 저장 |
| `npm run collect:kosis` | 빈 일자리율을 계산해 `industry-hiring/data.json` 저장 |
| `npm run collect:dart` | 대표 기업의 매출 증가율을 계산해 `industry-growth/data.json` 저장 (참고용) |

### 자동 수집

`.github/workflows/collect.yml`이 매주 한 번 세 수집기를 실행하고, 바뀐 `data.json`을 `main`에 커밋합니다. 그러면 Vercel이 사이트를 다시 배포합니다. 수집이나 규격 검사가 실패하면 아무것도 커밋하지 않아 지난번 값이 그대로 남습니다.

GitHub 서버 중 일부는 KOSIS에 연결되지 않습니다. 그래서 월요일부터 토요일까지 매일 아침(한국 시간) 확인하고, 그 주 값을 아직 받지 못했을 때만 수집합니다. 14일 넘게 받지 못하면 실행이 실패로 표시됩니다.

- 인증키는 저장소의 Settings > Secrets and variables > Actions에 `DART_API_KEY`, `KOSIS_API_KEY`로 넣습니다.
- 바로 실행하려면 Actions 탭에서 "산업 데이터 수집"을 고르고 Run workflow를 누릅니다. 연결되지 않는 서버가 걸려 실패하면 다시 실행합니다.
- `collect/`를 고친 PR에서는 저장하지 않고 수집만 시험합니다.

### 계산 기준과 출처

성장 속도의 환산 범위(-2~10%)는 2010년 이후 세 산업의 4개 분기 평균(-2.0~9.3%)이 들어가도록 정했습니다.

출처:

- [KOSIS 경제활동별 GDP 및 GNI](https://kosis.kr/statHtml/statHtml.do?orgId=301&tblId=DT_200Y106) (한국은행, 국민계정)
- [KOSIS 산업/규모별 고용](https://kosis.kr/statHtml/statHtml.do?orgId=118&tblId=DT_118N_MON066) (고용노동부, 사업체노동력조사)
- [OpenDART](https://opendart.fss.or.kr) (금융감독원 전자공시)

## Databricks 분석

`notebooks/industry_compass.py`는 Databricks Free Edition에서 실행하는 노트북입니다. 저장소의 `data.json`을 읽어 Bronze, Silver, Gold 테이블을 `career_compass` 스키마에 만듭니다. 사이트에는 최신 값만 있지만 Bronze에는 노트북을 실행할 때마다 그 수집분이 쌓이므로, 나중에 통계가 고쳐진 내역도 볼 수 있습니다.

1. Workspace에서 Create > Git folder를 누르고 이 저장소 주소를 넣습니다.
2. `notebooks/industry_compass`를 열고 Serverless에 연결한 뒤 Run all을 누릅니다.
3. `sources` 폴더를 찾지 못한다는 오류가 나면 위쪽 `repo_path` 칸에 `/Workspace`로 시작하는 Git 폴더 경로를 넣습니다.

Gold의 점수 계산은 `npm test`가 SQLite에서 실행해 사이트의 계산과 비교합니다.

### 매주 자동 실행

Databricks의 `career-compass-weekly` 작업이 매주 일요일 오전 9시(한국 시간)에 `main`의 노트북을 실행합니다. 통계 수집이 월~토에 이뤄지므로 그 주 값이 들어온 뒤입니다. 작업 설정은 `deploy/databricks_job.json`에 있습니다.

설정을 바꾸려면 이 파일을 고쳐 `main`에 합친 뒤, Actions 탭에서 "Databricks 작업 설치"를 고르고 Run workflow를 누릅니다. 작업을 고치고 한 번 시험 실행합니다.

- 설치할 때만 저장소 비밀 값 `DATABRICKS_HOST`(작업 공간 주소)와 `DATABRICKS_TOKEN`(`jobs` 권한의 토큰)이 필요합니다. 매주 실행에는 쓰지 않으므로 토큰은 지우거나 만료되어도 됩니다.
- 실패 알림은 공개 저장소에 메일 주소를 남기지 않으려고 넣지 않았습니다. 받으려면 Databricks의 작업 화면에서 Job notifications에 추가합니다. 다시 설치해도 지워지지 않습니다.

## Salesforce 지원 이력

지원 과정을 영업 파이프라인처럼 관리합니다. 회사는 Account, 지원 한 건은 Opportunity, 전형은 Stage입니다. 이 저장소에는 필드와 단계의 정의만 있고 실제 지원 내역은 없습니다.

| 추가한 것 | 쓰임 |
|---|---|
| Account의 산업 묶음 | `sources/industries.json`과 연결 |
| Opportunity의 지원일, 지원 직무, 지원 경로 | 산업별, 경로별 비교 |
| Opportunity의 도달한 전형 | 불합격이나 무응답이 되어도 어디까지 갔는지 남겨 전형별 통과율 계산 |
| 회사 키, 지원 키 | 여러 메일에 있는 같은 지원을 한 건으로 합침 |

Developer Edition에 설치하려면 Setup의 Agentforce Vibes에서 브라우저 편집기를 열고, 터미널에서 실행합니다.

```bash
git clone https://github.com/jaehyeonSUNG2024/career-compass.git
cd career-compass
sf project deploy start
sf org assign permset --name Career_Compass
```

마지막 명령은 새 필드를 볼 권한을 줍니다. 배포만 하면 관리자에게도 필드가 보이지 않습니다.

## 구조

```text
sfdx-project.json        Salesforce 프로젝트 설정
salesforce/              Salesforce 필드, 전형 단계, 권한 정의
collect/                 공개 데이터 수집기
notebooks/               Databricks 노트북
deploy/                  Databricks 예약 작업 정의와 설치
sources/                 데이터 모듈
  industries.json        비교할 산업 목록
  <모듈>/manifest.json   출처, 민감도, 연결 기준, 비교 축 정의
  <모듈>/demo.json       공개 데모용 가상 데이터
  <모듈>/data.json       수집기가 만든 실제 데이터. 있으면 demo.json 대신 사용
src/app/                 페이지: 한눈에 보기(/), 숫자의 근거(/evidence), 구조도(/structure)
src/lib/score.ts         점수 계산
src/lib/explain.ts       점수를 순위와 쉬운 말로 바꾸기
src/lib/sources.ts       모듈 읽기와 규격 검사
src/components/          화면
tests/                   테스트
```

## 비교 축 추가하기

1. `sources/` 아래에 폴더를 만들고 `industry-gdp/manifest.json`을 복사해 고칩니다. `id`는 폴더 이름과 같아야 합니다. `axis.scale`을 `null`로 두면 점수에 넣지 않고 추이만 보여주는 참고 지표가 됩니다. 점수에 넣는 축에는 첫 화면에 쓸 쉬운 문장인 `axis.plain`이 필요합니다.
2. 수집한 `data.json`이 아직 없으면 `demo.json`을 넣습니다. `"synthetic": true`가 없으면 빌드가 실패합니다.
3. `npm test`를 실행합니다. 통과하면 첫 화면의 기준, 점수, 추이 차트가 자동으로 추가됩니다.

데이터가 오는 길이 바뀌면 `src/components/Architecture.tsx`의 구조도도 함께 고칩니다.

산업은 최대 3개까지 색으로 구분됩니다. 더 늘리려면 `src/app/globals.css`의 `--series-*`와 차트 표현을 함께 바꿔야 합니다.

## 개인 데이터

`private/`, `.env*`, `PLAN.md`는 Git에 올라가지 않습니다. 실제 개인 데이터는 `sources/`에 넣지 않습니다.
