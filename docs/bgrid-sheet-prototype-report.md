# BGridSheet 실험 구현·검증 보고

> 검증일: 2026-10-24 (KST)\
> 검증 당시 브랜치: `codex/bgrid-sheet-prototype`\
> 예제 브랜치: `codex/spreadsheet-preview`\
> 기준 커밋: `535826afd139737a1b15cda885562aca58ea58a3`\
> 범위: 비배포 실험 컴포넌트 + 사이트 예제·메인 소개. 정식 npm API·릴리스 승인과 구분한다.

## 실행 위치

`npm run dev`로 사이트를 실행한 뒤 다음 경로에서 확인한다.

- `/learn/spreadsheet`: 한국어 가이드, 실제 예제, 전체 소스.
- `/en/learn/spreadsheet`: 영어 가이드·예제.
- `/demo/spreadsheet`: 예제만 표시하는 화면.
- `/`, `/en/`: BGridSheet 실험 소개와 예제 링크. 소개는 정적 HTML이며 계산 엔진을 불러오지 않는다.

예제는 `examples/SpreadsheetPrototypeExample.tsx`, 컴포넌트는 `examples/spreadsheet-prototype/BGridSheet.tsx`의 로컬 import를 사용한다. `beautiful-grid/spreadsheet` public export는 아직 없다.

## 구현한 경계와 재사용

| 영역 | 구현 |
| --- | --- |
| 기존 BGrid | `beautiful-grid/**` 변경 0파일·0줄. public props/ref/export/store/renderer 유지 |
| 문서 | 버전·dialect·capability·축 ID·sparse cell 원문. 단일 100×12 시트. 결과 cache 미저장 |
| 계산 | dev dependency `fast-formula-parser@1.0.19` + 내부 adapter. SUM/AVERAGE/IF, 수식·범위·혼합/절대 참조, 정적 cycle 검출 |
| 입력 | persistent 수식 입력줄, 후보 필터·Tab/Enter 삽입, 인자 signature, caret 참조 삽입·교체, pointer/키보드 범위 선택, 참조 색상 |
| 편집 | 숫자·문자·boolean·작은따옴표 literal, 확정·취소·최근 20개 undo/redo, readonly 전환 시 draft 보존 |
| 복사 | 같은 인스턴스·문서의 opaque token + 원본 snapshot + text 일치 확인. 상대 참조 이동, 값만 붙이기, 외부 TSV 값 입력 |
| 저장 | JSON 다운로드·파일 열기·새 문서. 잘못된 문서 원자적 거절, 저장 실패 재현, 외부 교체 중 draft 덮어쓰기 방지 |
| 사이트 재사용 | 기존 React demo loader·manifest·Learn/단독 예제 라우팅·소스 패널·i18n·theme 토큰 |
| 신규 view | native table/native scroll. Table/store의 행 데이터 계약을 억지로 공유하지 않음. 기존 Table 전체 복제 없음 |

파일 경계는 `types`, `document`, `references`, `engine`, `clipboard`, React view와 CSS로 나눴다. 함수 확장과 엔진 교체는 adapter에서, 향후 문서 기능은 capability/schema 검증에서 다룬다. 범용 plugins 등록 체계는 추가하지 않았다.

후보 엔진에서 빈 셀을 0으로 전달하면 AVERAGE 결과가 달라지고, 기본 SUM/AVERAGE가 참조 범위의 오류를 무시하는 차이를 확인했다. adapter가 빈 셀을 null로 보존하고 두 집계 함수의 오류 전파·빈 평균 오류를 정규화한다. 고정 fixture로 검증하며 이 보정만으로 전체 Excel 호환을 주장하지 않는다. 라이선스 원문은 사이트 `/notices/bgrid-sheet-prototype.txt`에 포함했다.

## 기술 검증 기록

| 검사 | 결과 |
| --- | --- |
| `npm run verify:library` | 55개 파일·580개 테스트, lint/CSS/README·packed CJS/ESM/types 소비자 통과 |
| `npm run verify:site` | 69개 테스트·타입 검사·211페이지 빌드·AI context metrics 검사 통과 |
| `node scripts/measure-spreadsheet-prototype.mjs` | grid/sheet/both/lazy graph와 100 KiB 추가 예산 검사 통과 |
| production preview | 메인에서 sheet JS·CSS 로드 0개; 예제 진입 후 실제 chunk 로드 및 SUM=210 확인 |

스크린샷: [production 데스크톱](./spreadsheet-implementation/preview-desktop.png) · [모바일 다크](./spreadsheet-implementation/preview-mobile-dark.png) · [영문 메인 소개](./spreadsheet-implementation/home-mobile-en.png)

자동 테스트는 별도 기대값으로 수식 결과·의존 재계산·빈 셀·오류 전파·cycle·원문 저장·엄격한 문서 검사·mixed reference·clipboard provenance·UI 입력·IME composition guard·readonly·교체 충돌을 확인한다. 두 시트와 실제 BGrid를 함께 렌더링하여 상태와 클립보드 격리도 검사한다.

Chrome/154 (ego-browser), macOS 환경에서 아래를 직접 수행했다. 개발 서버 smoke이며 실제 사용자 과제 통과율이 아니다.

| 시나리오 | 관찰 |
| --- | --- |
| `=SU` → 후보 삽입 → A1:B3 드래그 → 확정 | D1=210 |
| D2 AVERAGE, D3 IF, A2=35로 변경 | C2=75, D1=215, D2=215/3, D3=21.5 |
| F1 `=A1+$E$1` native copy → F2 native paste | 원문 `=A2+$E$1`, A2=35일 때 135 |
| JSON 다운로드 → 새 문서 → 실제 파일 열기 | 원문·계산 복원 |
| 지원하지 않는 schemaVersion JSON 열기 | 현재 D1=210 유지·파일 거절 안내 |
| 값만 붙여넣기 모드 + native Ctrl/Cmd+V | 110 값 입력·수식 원문 없음 |
| F2 → 방향키/Shift+방향키 → Enter 복귀 | `SUM(A1:B1)`=30 |
| `=SUM(` 확정 | 초안 유지·오류 안내·취소 가능 |
| 확정 직후 native undo/redo | D1=210 → blank → 210; grid focus 유지 |
| 저장 실패 재현·readonly 입력 시도 | 기존 원문 유지; A1=10 유지 |
| 390×844 화면 | 문서 폭 390px, 시트 viewport 326px(가이드)/356px(단독), 내부 table 1244px; 페이지 가로 넘침 없음 |
| 한·영 메인 소개 | 각 locale의 가이드로 연결; 정적 소개만 로드 |

macOS Chrome의 Ctrl/Cmd+Shift+V가 paste 이벤트를 내지 않는 환경을 확인하여 값만 붙여넣기 모드를 툴바에 제공했다. 일반 Ctrl/Cmd+V는 수식/값 모드 모두 실제 native clipboard로 확인했다.

검증 중 포커스 RAF 경합, 모바일 grid의 intrinsic minimum width, 단독 예제의 작은 화면 스크롤, 다크 테마 셀 글자색을 수정했다. 포커스는 DOM 반영 직후 layout effect로 이동시켜 연속 키 입력이 이전 editor로 전달되지 않게 했다.

## 번들과 계산 실측

`node scripts/measure-spreadsheet-prototype.mjs`: 소스 기반 ES2020 ESM 소비자, React peers external, minify, gzip level 9. 위반 시 nonzero이며 실제 엔진이 sheet graph에 존재하는 positive control도 확인한다.

| 소비자 | 초기 JS gzip | CSS gzip |
| --- | ---: | ---: |
| grid 전용 | 64.6 KiB | 9.2 KiB |
| sheet 전용 | 97.3 KiB | 1.7 KiB |
| 둘 다 정적 import | 161.6 KiB | 10.5 KiB |
| sheet를 dynamic import하는 소비자 | 64.6 KiB | esbuild는 CSS를 합쳐 출력하므로 초기 CSS 수치로 해석하지 않음 |

동시 import의 grid 대비 추가 비용은 약 **98.3 KiB gzip**이다. 후보 엔진은 adapter가 허용한 세 함수 외의 구현도 번들에 포함한다. 정식 채택 전 더 작은 엔진/모듈 분리가 필요한지 검토할 지점이다. 실제 라이브러리의 기존 dist 소비자 측정은 JS 64.4 + CSS 9.2 = 73.6 KiB gzip이며, 소스 fixture의 root export·컴파일 경로가 달라 위 표와 직접 byte 비교하지 않는다.

기존 root graph에는 sheet/engine 의존성이 없고 publish manifest에도 engine dependency가 없다. 엔진은 dev dependency라 현재 npm 배포물의 설치 의존성은 변하지 않는다. 개발 설치에서 엔진과 관련 6개 패키지 디렉터리의 합은 약 4.6 MiB다. 향후 일반 dependency로 배포한다면 설치 크기는 별도로 증가한다.

개발 브라우저에서 302 populated cells/100 formulas 문서 전체 재계산을 warmup 5회 후 30회 측정: median 약 2.7ms, p95 약 3.8ms, max 약 5.1ms. 이는 React paint·붙여넣기·첫 로딩·production build·실제 모바일 성능을 포함하지 않는다. 계획서의 production 상호작용 p95 gate를 통과한 결과가 아니다.

## 채택 전 남은 검증

- 5명 대상 핵심 과제 성공률, 시간, 개입, 데이터 손실 기록. 아직 사용자 시험을 하지 않았다.
- 실제 한글 IME, Chrome/Edge/Safari, VoiceOver/NVDA. composition 이벤트 자동 테스트와 390px 화면 검사는 이를 대체하지 않는다.
- production 입력/확정/paste 지연 측정, cold loading, 큰 문서 성능.
- 저장 지연·서버 저장/재조회 충돌. 현재는 로컬 파일과 실패 시뮬레이션만 있다.
- 사용 중인 최소 두 프로젝트의 변경 없는 build·핵심 UI 확인.
- public subpath/types/CSS 설계·최종 엔진·renderer 공유 범위. 현재 runtime·테마 재사용의 낮은 결합을 유지한 상태에서 판단한다.

정렬·필터·행열 구조 변경·병합·다중 시트·XLSX·서버 동기화는 이번 실험에 포함하지 않았다. 이 브랜치에서 직접 입력 흐름을 평가한 뒤 정식 도입 여부를 결정한다.

## 2026-11-21 Antigravity 외부 리뷰 요청

현재 브랜치의 미커밋 구현·테스트·사이트 연결 변경분을 Antigravity CLI에 전달했다. 짧은 연결 점검은 성공했으나 실제 패치 리뷰와 같은 대화의 후속 결과 요청은 각각 180초 제한에 도달했고, 최종 리뷰 응답은 받지 못했다. **외부 리뷰 미완료이며, 무결함·승인·리뷰 통과를 의미하지 않는다.**
