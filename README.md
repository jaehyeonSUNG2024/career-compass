# 커리어 나침반

산업 지표와 나의 데이터를 나란히 놓고 커리어 방향을 비교하는 대시보드입니다.

**현재 화면의 수치는 모두 가상 데이터이며 실제 산업 통계가 아닙니다.**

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

## 구조

```text
sources/                 데이터 모듈
  industries.json        비교할 산업 목록
  <모듈>/manifest.json   출처, 민감도, 연결 기준, 비교 축 정의
  <모듈>/demo.json       공개 데모용 가상 데이터
src/lib/score.ts         점수 계산
src/lib/sources.ts       모듈 읽기와 규격 검사
src/components/          화면
tests/                   테스트
```

## 비교 축 추가하기

1. `sources/` 아래에 폴더를 만들고 `industry-growth/manifest.json`을 복사해 고칩니다. `id`는 폴더 이름과 같아야 합니다.
2. 같은 폴더에 `demo.json`을 넣습니다. `"synthetic": true`가 없으면 빌드가 실패합니다.
3. `npm test`를 실행합니다. 통과하면 화면에 가중치 조절, 점수, 추이 차트가 자동으로 추가됩니다.

산업은 최대 3개까지 색으로 구분됩니다. 더 늘리려면 `src/app/globals.css`의 `--series-*`와 차트 표현을 함께 바꿔야 합니다.

## 개인 데이터

`private/`, `.env*`, `PLAN.md`는 Git에 올라가지 않습니다. 실제 개인 데이터는 `sources/`에 넣지 않습니다.
