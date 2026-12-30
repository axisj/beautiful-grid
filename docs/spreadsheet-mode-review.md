# BGridSheet 최소 변경안 리뷰

> 작성일: 2026-10-23\
> 대상: [최소 변경 설계](./spreadsheet-mode-design.md) · [프로토타입 계획](./bgrid-sheet-prototype-plan.md)\
> 방식: 현재 소스와 공개 계약 대조, 최소 변경 범위 및 반례를 작성자가 자체 검토. 독립 리뷰어의 검증은 아니다.\
> 결론: 기존 BGrid를 유지하고 BGridSheet를 별도 진입점으로 추가하는 방향으로 수정. 후속 승인으로 예제 경로에 prototype를 구현했다. [구현 보고](./bgrid-sheet-prototype-report.md)의 기술 검증 범위와 별개로 실사용 검증·정식 구현 채택은 미완료다.

## 1. 이전 안에서 제거한 것

전체 기능 플러그인화, BGridCore 공개, mode dispatcher, public host protocol/registry, symbol ref 확장, 새 BGrid overload, 별도 spreadsheet npm package를 제거했다. 기존 필터·스크롤바·컨텍스트 메뉴·editor plugin을 다시 조립하는 작업도 하지 않는다.

기존 BGridProps/BGridRef와 generic 추론을 변경하는 대신 BGridSheetProps/BGridSheetRef를 spreadsheet subpath에서만 제공한다. 공유 코어를 먼저 구축하는 방식 대신 순수 geometry·좌표 도구부터 재사용한다. 기존 Table/store를 변경해야만 renderer를 공유할 수 있다면 좁은 시트 전용 view로 사용성만 먼저 확인한다.

## 2. 최소 변경안에서 검토·반영한 위험

아래 우선순위는 미조치 시의 영향이다. 반영은 설계 수정이며 실행 코드가 검증되었다는 의미가 아니다.

| ID | 우선순위 | 위험 | 반영 |
| --- | --- | --- | --- |
| R1 | P1 | 같은 BGrid에 시트 overload/props를 추가해 기존 generic·ref 추론이 변함 | 이름과 subpath가 다른 BGridSheet, root 타입 무변경 (§3/12) |
| R2 | P1 | 범용 plugin 호스트 구축이 수식 도입의 선행 대규모 작업이 됨 | registry·mode·BGridCore·별도 패키지 제거 (§1/4) |
| R3 | P1 | renderer 재사용을 위해 Table/store 전체를 추출·재작성 | 재사용 우선순위와 3파일/150줄 검토 경보, 기존 계약 변경 시 즉시 중단 (§10) |
| R4 | P1 | 화면 결과와 clipboard·저장 원문이 서로 다른 경로를 읽음 | 시트 내부 controller가 표시·원문·commit·copy·save를 일관되게 소유 (§6/9/10) |
| R5 | P1 | row identity와 업무 record identity를 섞어 A1 참조 대상이 바뀜 | 논리 좌표·축 id·셀 내용의 의미 유지, sort/filter는 P0 제외 (§5/7, prototype §4) |
| R6 | P1 | API/서버 응답이 로컬 draft·최신 문서를 덮어씀 | controlled 갱신과 서버 저장 분리, revision/문서 교체·원본 보존 (§6) |
| R7 | P1 | 계산 완료 후에야 원본 callback을 보내 상태 갱신 순서가 꼬임 | 원본 callback과 계산 snapshot을 분리, stale 계산 응답 폐기 (§6/8) |
| R8 | P1 | 내부 clipboard의 text 일치만으로 stale 수식을 복원 | native token+fingerprint, 같은 runtime/문서 한정, 복구/실패 안내 (§9) |
| R9 | P1 | sparse 배열 문서라고 매 commit O(변경 셀) 비용이라 오해 | snapshot 얕은 복사의 O(populated) 비용 명시, 100행 실험과 대규모 평가 분리 (§6/8) |
| R10 | P1 | 같은 패키지의 subpath만 만들면 root 번들·설치 크기도 자동 분리된다고 오해 | root import graph/CJS/types/CSS 검사, engine 설치 용량 별도 기록 (§4/11) |
| R11 | P1 | 기존 bundle script의 notice를 회귀 차단 gate로 간주 | byte·의존 그래프 위반 시 nonzero 검사 요구 (§11) |
| R12 | P2 | 원래 상세 기능 계약을 모두 prototype에 구현해 범위 재팽창 | P0 함수 3개·100×12·native scroll, 정렬/필터/고정/구조 변경 제외 (prototype §3~4) |
| R13 | P1 | 모형에서 되는 clipboard/IME/참조 선택을 실제 사용성으로 오인 | 실제 브라우저·실제 계산·일반 copy/paste·업무 사용자 과제 필수 (prototype §6~7) |
| R14 | P1 | 미지원 schema 필드를 삭제하고 저장해 문서 손실 | unsupported capability/실제 필드 확인 후 거절, 원본 보존 (§5, prototype §4) |
| R15 | P2 | 임시 코드 중복이 영구 Table fork로 굳어짐 | 작은 view/overlay 중복만 허용, 복제 원인·범위 보고, 전체 Table 복제 금지 (§10) |
| R16 | P1 | 설계/소규모 prototype 통과를 기존 프로젝트 호환·정식 출시 승인으로 오인 | 산출물과 미검증 상태 명시, P0 이후 사용자 판단·실제 프로젝트 검증 분리 (§12~15) |

## 3. 범위와 확장성 판단

### 현재 충분한 경계

별도 컴포넌트·별도 진입점·시트 내부 engine adapter이면 현재 수식 요구를 검토할 수 있다. 내부 함수·파일 경계를 만드는 것과 제3자가 구현해야 하는 public ABI를 제공하는 것은 다르다. 후자는 지금 필요하지 않다.

미래 함수 추가, XLSX, 여러 시트, 대형 편집 패널은 실제 수요가 생길 때 sheet 전용 API/subpath로 확장할 수 있다. 이를 위해 기존 기능을 전부 플러그인으로 바꿀 필요는 없다. root와 sheet가 같은 버전으로 배포되므로 별도 core/plugin 버전 조합 검사도 만들지 않는다.

### 재사용의 한계

순수 좌표·범위·viewport 계산은 재사용 가능성이 높다. Table·store·text gateway는 업무 데이터와 직접 연결되어 있어 그대로 공유 가능하다고 단정하지 않는다. 재사용률을 높이기 위해 기존 BGrid를 바꾸는 비용이 신규 view보다 커지면 최소 변경안의 목적을 잃는다.

prototype의 새 view는 검증용이며 바로 정식 renderer로 확정하지 않는다. 사용성은 통과했지만 renderer 통합이 대규모 변경을 요구하면, 사용자에게 비용·대안·기존 프로젝트 영향을 다시 제시해야 한다.

### 설치와 브라우저 번들

같은 package에 계산 엔진이 일반 dependency로 들어가면 모든 설치의 크기는 증가할 수 있다. 기본 browser graph에 engine이 없는 것만으로 설치 크기까지 유지된다고 표현하지 않는다. engine의 모듈 최상위 side effect·CJS import·타입 의존성도 확인해야 한다.

## 4. 실제로 남은 결정과 중단 조건

| 결정/위험 | 확인 방법 | 실패 시 |
| --- | --- | --- |
| 핵심 입력 사용성 | T1~T5 과제별 4/5명 무개입 완료, 손실 0 | UX 수정 후 재검증 또는 도입 보류 |
| IME·clipboard·scroll | 실제 Chrome/Edge/Safari와 T6~T11 | 우회 동작으로 성공을 꾸미지 않고 중단 |
| 재사용 비용 | 기존 파일별 diff, 3파일/150줄 경보 및 계약 변경 여부 | 별도 view로 실험하거나 범위 재논의 |
| engine 선택 | P0 문법·함수·참조 변환·오류·배포 조건 fixture | 후보 교체 또는 도입 보류; 범용 엔진 개발로 확대 금지 |
| root bundle 격리 | root/sheet/both/lazy ESM/CJS/types/CSS 검사 | package 연결/의존 방향 수정 전 진행 금지 |
| 대규모 원본/계산 비용 | P0 이후 10k×50·50k populated 평가 | 문서/renderer 선택 재검토; 100행 결과로 대체 금지 |
| 실제 프로젝트 호환 | 정식 도입 전 최소 2곳의 변경 없는 build·핵심 UI | 회귀 수정·재검증 전 배포 보류 |

prototype 코드는 별도 브랜치에 구현했고 자동 테스트·Chrome 기술 smoke를 진행했다. 사용자 참가자·실제 모바일/IME/보조기술·사용 중인 프로젝트 검증은 아직 없다. 기술 smoke를 정식 채택 승인으로 간주하지 않는다.

## 5. 근거와 검증 한계

현재 소스의 공개 타입·컴포넌트·store·package export·consumer/bundle script를 근거로 검토했다. 앞선 설계 단계에서 같은 기준 소스에 대해 `npm run measure:library:bundle`가 exit 0으로 완료됐고, 초기 JS 64.4/CSS 9.2/합계 73.6 KiB gzip이었다. 이것은 새 BGridSheet 비용이 아닌 기존 기준선이다. 이번 문서 수정에서 그 측정을 반복한 것으로 보고하지 않는다.

문서의 schema/JSON 예제·좌표·새 ref 타입을 strict TypeScript로 검사하고 잘못된 formula record의 negative fixture를 확인했다. 상대 링크·코드 fence·삭제한 API의 잔존 여부(negative control 포함), 고정 데이터의 산술 기대값과 T1~T11 목록도 확인했다. 기존 구현 소스·package 의존성·generated metric에는 diff가 없다. 문서 검사는 수식 엔진, 전체 proposed API, 실제 UX·호환성 검증을 대체하지 않는다.

## 6. 진행 판단

다음 후보는 전체 리팩터링이 아니라 [한정된 BGridSheet 프로토타입](./bgrid-sheet-prototype-plan.md)이다. 실행 화면·원본 fixture·사용자 과제 결과·변경량·번들/입력 측정 보고를 보고 정식 구현을 결정한다.

prototype가 실패하더라도 기존 BGrid는 현재 방식으로 계속 사용할 수 있어야 한다. 성공하더라도 정렬·필터·구조 편집·대규모 최적화는 별도 범위로 판단한다. 이 설계는 그 중단·확장 경계를 명확하게 하는 최소 변경 제안이다.
