# BGridSheet 최소 변경 설계

> 상태: 비배포 프로토타입·사이트 예제 구현 · 정식 API와 사용자 사용성 검증은 미완료\
> 작성일: 2026-10-23\
> 기준: beautiful-grid 1.0.20 / `535826afd139737a1b15cda885562aca58ea58a3`\
> 검토 결과: [확장성·호환성 리뷰](./spreadsheet-mode-review.md)\
> 수정 방향: 전체 플러그인화 제외 · 기존 BGrid 유지 · 같은 패키지의 별도 BGridSheet 진입점
> 프로토타입 범위: [사용성 검증 계획](./bgrid-sheet-prototype-plan.md)
> 실험 결과: [구현·검증 보고](./bgrid-sheet-prototype-report.md)
> 파일명은 기존 링크를 보존한다. 이 문서의 신규 API는 제안이며 현재 사용할 수 있는 기능이 아니다.

## 1. 제품 결정과 작업 범위

기존 `BGrid`의 이름·props·타입·기본 동작을 유지하고, 정식 채택 시 같은 npm 패키지의 `beautiful-grid/spreadsheet` 진입점에 `BGridSheet`를 추가하는 것을 제안한다. 공개 `mode`, `plugins`, `BGridCore`, 범용 확장 호스트, 별도 spreadsheet npm 패키지는 도입하지 않는다. 기존 컬럼 필터·스크롤바·컨텍스트 메뉴·editor plugin도 재구성하지 않는다.

`BGrid`는 API의 `BGridDataItem<T>[]`와 `columns`를 계속 사용한다. `BGridSheet`는 셀 값·수식·행렬 순서를 가진 JSON 문서를 원본으로 사용한다. 시트는 API 응답으로 명시적으로 생성할 수 있으나 일반 재조회가 편집 문서를 자동 덮어쓰지 않는다. root import는 sheet 구현·타입·CSS를 참조하지 않는다.

최소 변경의 우선순위는 기존 사용자 호환 → 기본 번들 격리 → 수식 입력 사용성 → 검증된 코드 재사용이다. 재사용을 위해 Table/store 전체를 공통 코어로 바꾸지 않는다. 순수 좌표·범위·스크롤 도구는 먼저 재사용하고, 직접 재사용하기 어려운 화면은 작은 시트 전용 view로 실험한다. 제한된 실험 코드 중복은 허용하지만 전체 Table를 복사해 영구 fork하지 않는다.

추가 승인된 실험 작업으로 `codex/bgrid-sheet-prototype` 브랜치에서 비배포 prototype와 한·영 사이트 예제·메인 소개를 구현했다. 사용자 실험과 정식 API 배포는 별도 판단이다. 최종 기능 후보의 상세 규칙은 §5~9에 보존하되 prototype에서 실제 구현할 범위는 별도 계획의 P0 목록만 따른다.

### 최소 사용자 경험

1. 일반 값 또는 `=`로 시작하는 수식을 같은 셀에서 입력한다.
2. 함수 자동완성·인자 안내를 받으며 다른 행의 셀과 범위를 선택한다.
3. 결과를 표시하고 재편집하면 원문을 보여준다.
4. 선택·스크롤·IME·취소·복사 중 원문과 참조가 유실되지 않는다.
5. 문서를 JSON으로 저장·재열기하여 같은 원본과 결과를 재현한다.

Excel 전체 호환, 기존 기능 전체 플러그인화, 실시간 공동 편집, 서버 데이터 바인딩, 여러 시트 UI, XLSX 수식 보존은 이번 최소 변경과 prototype의 필수 조건이 아니다.

## 2. 현재 코드에서 확인한 사실

| 근거 | 확인 내용 | 설계 영향 |
| --- | --- | --- |
| `beautiful-grid/types.ts`의 `BGridProps<T>` | 공개 interface이며 `columns` 필수, `data`는 행 wrapper 배열 | 기존 interface를 union으로 교체하지 않는다 |
| `beautiful-grid/BGrid.tsx` | 열 left 계산, visibility, query, tree, pivot와 store 초기화 담당 | BGridSheet를 기존 query/tree/pivot 파이프라인에 억지로 통과시키지 않는다 |
| `TableBodyRow.tsx` | `getCellValueByRowKey(column.key, item.values)`로 표시값 읽음 | 표시값과 편집 원문을 분리하는 연결 지점 필요 |
| `createAppStore.tsx`의 `requestCellCommit` | visible/source 행 매핑, row metadata, `onChangeData`와 연결 | 시트 문서 변경을 기존 행 변경으로 위장하지 않는다 |
| `CellTextEditorGateway.tsx` | IME·키보드 입력·포커스·blur 확정 처리 | 입력 기반은 공유하되 참조 선택 시 blur 처리 변경 필요 |
| `PluginCellEditor.tsx` | editor host/portal 밖 pointerdown 시 취소 | 기존 editor plugin만으로 수식 선택을 구현할 수 없다 |
| `cellSelectionGeometry.ts`, selection overlay | 고정 행·열을 포함한 범위 geometry 계산 | 참조 강조에 재사용 가능, 선택 상태 자체는 별도 유지 |
| `Table.tsx`, export/search utility | 값 접근·선택·paste·내보내기가 여러 지점에 분산 | 렌더링만 연결하면 데이터 경로가 불일치할 수 있다 |
| `package.json`, manifest 생성 스크립트 | CJS/ESM/types/CSS와 `./editors` 제공 | 기존 export를 유지하고 확장용 subpath만 추가 |
| `scripts/measure-library-bundle.mjs` | 실제 dist ESM을 측정, 선택 기능을 별도 chunk로 검사 | 같은 방식으로 기본/시트/선택 기능을 따로 측정 |
| 인접 `beautiful-grid-plugins` 저장소 | editor integration 패키지를 별도 배포 | 기존 editor 패키지는 그대로 유지하며 시트는 같은 패키지의 subpath로 추가 |

기존 장기 아이디어는 [이전 수식 검토안](./excel-formula-development-plan.md)에 남긴다. 그 안의 custom clipboard MIME, 직접 파서 구현, 전체 Excel 호환 암시는 확정된 구현 요건이 아니며 본 문서의 계약으로 재검토한다.

## 3. 공개 API: 기존 BGrid와 새로운 BGridSheet

### 3.1 사용 예

```tsx
// 기존 사용법은 변경하지 않는다.
import { BGrid } from 'beautiful-grid';
<BGrid<Order> width={900} height={500} data={rows} columns={columns} />
```

```tsx
// 제안 API. 별도 mode나 등록 과정 없이 시트 컴포넌트를 사용한다.
import * as React from 'react';
import { BGridSheet, type SpreadsheetDocument } from 'beautiful-grid/spreadsheet';
import 'beautiful-grid/style.css';
import 'beautiful-grid/spreadsheet/style.css';

function SheetEditor({ initialDocument }: { initialDocument: SpreadsheetDocument }) {
  const [document, setDocument] = React.useState(initialDocument);
  return (
    <BGridSheet
      width={900}
      height={500}
      document={document}
      onDocumentChange={setDocument}
      locale="ko-KR"
      editable
    />
  );
}
```

`BGridSheet`와 시트 타입은 subpath에서만 export한다. root에서 같은 이름의 BGrid를 다시 정의하거나 spreadsheet overload를 추가하지 않는다. 기존 `BGridProps<T>`, `BGridRef<T>`, `ComponentProps<typeof BGrid>`의 의미를 바꾸지 않는다. callback 두 번째 인자는 선택적으로 소비하므로 `setDocument`를 직접 전달할 수 있다.

### 3.2 BGridSheet 전용 계약

`BGridSheetProps`는 새 독립 interface로 정의한다. 기존 BGridProps 전체를 Omit/extends하여 자동 상속하지 않는다. UI 설정도 필요한 필드만 명시하고, 다음 props 이외의 기존 grid 기능을 자동 지원한다고 표현하지 않는다.

| prop | 계약 |
| --- | --- |
| `document: SpreadsheetDocument` | 필수 controlled 원본 문서 |
| `onDocumentChange?: (next: SpreadsheetDocument, meta: SheetDocumentChangeMeta) => void` | 부모 상태를 동기 갱신; 서버 저장과 분리 |
| `width`, `height` | 필수 viewport 크기 |
| `editable?: boolean` | 기본 false; true면 변경 callback 필수 |
| `disabled?: boolean` | 표시·스크롤을 유지하면서 사용자 상호작용 차단 |
| `locale?: string` | 기본 en-US; 화면 언어·서식 설정, 수식 원문의 구분자는 불변 |
| `className`, `style` | 새 시트 root에 적용하는 외관 설정 |
| `ref?: React.Ref<BGridSheetRef>` | 시트 원본·계산·포커스·충돌 처리용 별도 ref |
| `onConfigurationError?: (error: SheetConfigurationError) => void` | 문서 검증·설정 실패 관찰 |
| `onDocumentConflict?: (event: SheetDocumentConflict) => void` | 외부 snapshot과 로컬 편집 충돌 관찰 |

```ts
interface SheetDocumentChangeMeta {
  documentId: string;
  transactionId: string;
  baseRevision: number;
  revision: number;
  origin: 'edit' | 'paste' | 'structure' | 'undo' | 'redo' | 'programmatic';
}

interface BGridSheetRef {
  getDocument(): SpreadsheetDocument;
  whenCalculated(revision?: number): Promise<void>;
  focusCell(cell: { rowIndex: number; columnIndex: number }): void;
  resolveDocumentConflict(options: {
    action: 'keep-local' | 'accept-incoming';
    discardDraft?: boolean;
  }): void;
}
```

`SheetConfigurationError`는 code/message와 문서 검증 위치를 가진다. `SheetDocumentConflict`의 내용은 §6에 정의한다. 이 타입들은 모두 spreadsheet 진입점 소유이며 root 선언 파일이 import하지 않는다. prototype는 ref·충돌 UI 등 전체 정식 API를 모두 구현할 필요는 없고, 실제 사용하는 경로와 미구현 경로를 문서화한다.

BGridSheet에 `data`, `columns`, `rowKey`, `onChangeData`, `dataControl`, `tree`, `pivot`, `masterDetail`, `cellMergeOptions`를 전달하는 사용법은 제공하지 않는다. 행렬·고정 영역·서식·후속 정렬/필터는 문서와 시트 내부 명령이 소유한다. 기존 `itemRender<T>` 인자를 시트에 위장 공급하지 않는다. 기존 BGrid 쪽에는 금지 prop이나 새로운 필드를 추가하지 않는다.

`readOnly`와 editable을 중복 제공하지 않는다. 다른 id의 문서로 교체하기 전에는 앱이 draft 저장·취소를 결정하고 새 key로 remount한다. BGrid와 BGridSheet 사이의 자동 데이터 변환은 없다.

### 3.3 설정 오류

잘못된 문서 format/schema/capability 또는 `editable`인데 callback이 없는 경우 편집 가능한 빈 시트로 대체하지 않는다. 개발·운영 모두 오류 code가 있는 surface를 제공하고 원본을 보존한다. validation은 render 중 부작용 없이 수행하고 알림 callback은 effect에서 전달한다. StrictMode의 같은 오류 알림은 mount 세대 안에서 중복 제거한다. 이 오류 처리는 새 컴포넌트 안에서만 동작한다.

## 4. 같은 패키지의 별도 진입점과 내부 수명

### 4.1 의존 방향

```text
beautiful-grid                 → 기존 BGrid → 기존 store / Table
beautiful-grid/spreadsheet     → BGridSheet → 시트 controller / 전용 view / 계산 엔진
                                           └─ 검증된 내부 좌표·범위·스크롤·표시 도구 재사용
```

기존 root에서 spreadsheet를 import/re-export/dynamic import하지 않는다. 두 컴포넌트를 선택하는 dispatcher, 전역 등록, public host protocol, symbol 확장 슬롯은 만들지 않는다. 기존 editor plugin API는 그대로 남으며 이번 설계의 확장 구조로 전환하지 않는다.

### 4.2 추가할 배포 표면

| 진입점 | 제공 | root와의 관계 |
| --- | --- | --- |
| `beautiful-grid` | 기존 BGrid와 기존 export | 변경 없이 유지 |
| `beautiful-grid/spreadsheet` | BGridSheet, 문서 타입, 명시적 문서 생성 helper | 신규 export만 추가, root에서 참조 안 함 |
| `beautiful-grid/style.css` | 기존 기본 스타일 | 시트 선택자 추가 안 함 |
| `beautiful-grid/spreadsheet/style.css` | 수식 입력·참조 강조 등 새 시트 스타일 | 시트 사용자만 명시 import |

`beautiful-grid/spreadsheet` 내부에는 자신의 index/types/controller/view/engineAdapter를 두되 이것은 소스 정리 경계이지 제3자 플러그인 ABI가 아니다. 기존 utils barrel에 sheet 코드를 넣지 않는다. package exports에 CJS/ESM/types/CSS의 새 subpath를 추가하고 manifest 생성 규칙과 pack 검사를 확장한다. root entry·types·기존 export path는 유지한다. CSS sideEffects 패턴은 새 CSS가 제거되지 않도록 검증하되 기존 CSS import 의미를 바꾸지 않는다.

별도 npm package·배포 버전·코어 peer 범위는 필요 없다. 계산 엔진을 같은 package의 일반 dependency로 채택하면 grid-only 사용자의 설치 용량은 늘어날 수 있다. 초기 브라우저 번들 분리와 설치 용량은 따로 측정한다. optionalDependencies를 사용해 설치 실패를 숨기거나 런타임 CDN에서 자동으로 가져오지 않는다. prototype의 후보 dependency가 정식 dependency 선정으로 자동 이어지지는 않는다.

XLSX·여러 줄 편집 패널·Worker가 실제 필요해질 때 별도 subpath를 검토한다. 미리 generic registry나 배포 계약을 구축하지 않는다. 사용자 함수 확장 역시 실제 요구가 검증된 뒤 sheet 전용 typed 설정으로 설계한다.

### 4.3 BGridSheet 내부 runtime

각 BGridSheet mount에서 document index·engine·draft·selection·undo·clipboard를 독립적으로 만든다. 검증 → engine 준비 → 최초 계산 → ready 순서이며 준비 전 편집을 막는다. 생성·구독은 effect 수명과 결합하고 render/SSR 중 DOM 작업을 하지 않는다. dispose는 계산·listener·portal·RAF·구독·engine을 정리한다.

여러 시트 인스턴스와 기존 BGrid가 한 화면에 있어도 mutable store나 engine을 공유하지 않는다. engine adapter는 시트 내부 교체 지점이고 기존 Zustand store에 접근하지 않는다. 입력 우선순위는 수식 editor → 시트 명령 → 기본 navigation → 브라우저 기본으로 고정한다. 기능 배열의 등록 순서로 동작을 덮어쓰는 구조는 없다.

BGridSheet SSR은 고정 크기 loading surface를 출력하고 첫 hydration도 같은 상태에서 시작한다. module top-level의 window/document 접근은 금지한다. 기존 grid의 SSR은 수정하지 않는다. package version과 문서 schema/dialect는 구분하되 public plugin protocol version은 존재하지 않는다.

### 4.4 최소 변경 파일 경계

추가 후보는 `beautiful-grid/spreadsheet/**`, sheet 전용 테스트·예제, package export/build/CSS 복사 규칙과 관련 문서다. 기존 `BGrid.tsx`, `types.ts`의 BGrid 계약, `createAppStore.tsx`, `Table.tsx`, 기존 editor 동작 변경은 기본 범위 밖이다. 순수 helper의 작은 내부 추출만 예외적으로 검토한다. 기존 controller·store 전체에 adapter를 도입해야만 진행할 수 있다면 작업을 멈추고 변경량·대안을 먼저 보고한다.

## 5. 문서 데이터 형식 v1

### 5.1 원칙

JSON에는 원래 값과 수식, 주소를 정의하는 행렬 순서, 필요한 레이아웃을 저장한다. 계산 결과·AST·의존 graph·현재 편집 draft·선택·스크롤·worker 상태는 저장하지 않는다. v1과 P0의 저장 경로는 전체 JSON snapshot이다. 향후 필요가 확인되면 transaction 단위 서버 저장을 별도로 설계할 수 있지만 이번 최소 변경안에 patch 전송 API를 추가하지 않는다.

### 5.2 스키마

다음 타입과 JSON 예제가 v1의 제안 계약이다. row/column id는 위치 대신 구조 변경 이력과 셀 저장에 쓰고, 수식은 사용자에게 보이는 A1 좌표를 원본으로 사용한다. 정렬 시 record id를 따라가는 API 그리드 의미와 구분한다.

```ts
type SheetScalar = string | number | boolean | null;

type CellContent =
  | { kind: 'blank' }
  | { kind: 'value'; value: SheetScalar }
  | { kind: 'formula'; expression: string };

interface SheetCell {
  rowId: string;
  columnId: string;
  content: CellContent;
  styleId?: string;
}

interface SheetAxis {
  id: string;
  size?: number;
  hidden?: boolean;
}

interface SheetStyle {
  format?: 'general' | 'number' | 'currency' | 'percent' | 'date';
  align?: 'left' | 'center' | 'right';
  decimalPlaces?: number;
}

interface SheetRange {
  startRowId: string;
  endRowId: string;
  startColumnId: string;
  endColumnId: string;
}

type SheetFilterPredicate =
  | { kind: 'values'; values: SheetScalar[]; includeBlank?: boolean }
  | { kind: 'number'; operator: 'eq' | 'gt' | 'gte' | 'lt' | 'lte'; value: number }
  | { kind: 'text'; operator: 'contains' | 'equals'; value: string };

interface SheetFilter {
  range: SheetRange;
  headerRow: boolean;
  predicates: Array<{ columnId: string; predicate: SheetFilterPredicate }>;
}

interface SpreadsheetSheet {
  id: string;
  name: string;
  rows: SheetAxis[];
  columns: SheetAxis[];
  cells: SheetCell[];
  defaults: { rowHeight: number; columnWidth: number };
  frozen: { rowCount: number; columnCount: number };
  styles?: Record<string, SheetStyle>;
  merges?: SheetRange[];
  filter?: SheetFilter;
}

interface SpreadsheetDocument {
  format: 'beautiful-grid/spreadsheet';
  schemaVersion: 1;
  id: string;
  revision: number;
  formulaDialect: 'bgrid-a1-v1';
  requiredCapabilities: string[];
  sheets: SpreadsheetSheet[];
  extensions?: Record<string, unknown>;
}
```

`size`는 rows에서 높이, columns에서 너비다. 기본값은 defaults를 사용한다. 숨김은 0 크기 대신 `hidden: true`로 저장한다. 필터로 숨겨진 행은 `hidden`에 합치지 않고 filter 결과로 파생한다. `styles`는 서식 설명이며 ReactNode·CSS 함수·event handler·HTML을 저장하지 않는다. 날짜는 첫 범위에서는 숫자 serial과 date format의 조합으로 처리하고 기준 date system은 `bgrid-a1-v1`에서 고정한다. 시간대 기반 업무 날짜를 자동 변환하지 않는다. 정확한 serial epoch·1900 호환 규칙은 엔진 선정 gate에서 명문화하며 그 전에는 date format capability를 제공하지 않는다.

### 5.3 최소 유효 예제

```json
{
  "format": "beautiful-grid/spreadsheet",
  "schemaVersion": 1,
  "id": "budget-2026",
  "revision": 0,
  "formulaDialect": "bgrid-a1-v1",
  "requiredCapabilities": ["formulas.basic"],
  "sheets": [
    {
      "id": "sheet-main",
      "name": "예산",
      "rows": [{ "id": "r1" }, { "id": "r2" }],
      "columns": [{ "id": "c1" }, { "id": "c2" }, { "id": "c3" }],
      "cells": [
        { "rowId": "r1", "columnId": "c1", "content": { "kind": "value", "value": 10 } },
        { "rowId": "r1", "columnId": "c2", "content": { "kind": "value", "value": 20 } },
        { "rowId": "r1", "columnId": "c3", "content": { "kind": "formula", "expression": "=SUM(A1:B1)" } },
        { "rowId": "r2", "columnId": "c1", "content": { "kind": "formula", "expression": "=C1*2" } }
      ],
      "defaults": { "rowHeight": 30, "columnWidth": 100 },
      "frozen": { "rowCount": 0, "columnCount": 0 }
    }
  ]
}
```

이 document의 계산 결과는 C1=30, A2=60이며 결과 자체는 저장하지 않는다. cells에 없는 좌표는 빈 셀이다. `null`, 빈 문자열, 숫자 0, false는 서로 다른 원본 값으로 유지한다. 빈 셀의 함수별 숫자 변환·문자열 처리 규칙은 dialect contract test로 고정한다.

서식만 있는 빈 셀은 `content: { kind: 'blank' }`로 보존한다. 서식 없는 blank record는 직렬화 시 생략할 수 있다. 일반 Delete/clear-cells는 내용을 blank로 바꾸고 서식은 유지한다. 서식까지 지우는 command는 별도 동작이다. `set-cells`는 전달한 셀 record를 완전히 교체하므로 일반 편집 command는 기존 styleId를 합쳐 전달한다. formula→value 전환도 동일하다.

`kind: 'value', value: '=SUM(A1:B1)'`는 문자열이다. 저장 시 첫 글자 `=`로 수식 여부를 다시 추측하지 않는다. UI에서 앞 apostrophe로 입력한 `'=SUM(A1:B1)`는 apostrophe를 escape로 소비하고 value 문자열로 저장한다. 문자열을 다시 편집할 때 escape를 복원한다. TSV 외부 붙여넣기는 기본적으로 텍스트·숫자·불리언 값이며, 수식으로 해석하려면 명시적인 수식 붙여넣기 동작이 필요하다.

### 5.4 검증·이관

유효한 id와 참조 대상, axis id 고유성, 셀 좌표 중복 없음, finite number, revision 정수, row/column 크기·고정 수 범위, 병합 겹침 없음, 필터의 열 포함 여부를 검증한다. `NaN`, Infinity, 함수, Date 객체는 JSON 저장값으로 허용하지 않는다. 빈 시트는 rows/columns를 각각 최소 1개 갖는다. 병합·필터는 해당 capability가 없는 runtime에서 편집하지 않는다.

알 수 없는 상위 schemaVersion·dialect·필수 capability는 열기 실패로 처리하고 원본 JSON을 그대로 보존한다. `extensions`는 역직렬화 시 보존하지만 자동 실행하지 않는다. extension payload를 가진 셀·구조를 변경할 때 관련 handler가 없으면 편집을 차단한다. 모르는 extension을 삭제하고 저장하지 않는다. 필수 의미가 있는 extension은 requiredCapabilities에도 선언해야 한다.

`schemaVersion` 변경은 순수 함수 migration과 왕복 fixture를 동반한다. id·수식 의미를 손실 없이 보존할 수 없는 migration은 자동 수행하지 않는다. v1은 sheets 배열을 사용하되 한 시트만 지원한다. 두 개 이상인 문서는 `sheets.multiple` capability를 요구하고 첫 출시 runtime에서 명확히 거절한다. 지원하지 않는 여러 시트를 몰래 잘라서 저장하지 않는다.

`formulas.basic`의 의미는 사칙연산·비교·동일 시트 참조·range·상대/절대/혼합 주소와 SUM/AVERAGE/IF로 고정한다. 따라서 P0도 이 capability를 검증할 수 있다. 정식 후보의 MIN/MAX/COUNT/ROUND는 `formulas.extended`, SUBTOTAL과 visibility 연동은 `formulas.subtotal`로 구분한다. 정렬·필터·고정·병합 같은 후속 기능은 각각 필요한 capability를 선언하며, P0에서는 requiredCapabilities뿐 아니라 실제 문서 필드/함수도 확인하여 미지원 의미를 놓치지 않는다. 이름을 모르는 함수는 §8의 #NAME? 원문 보존 규칙을 따르되, 설치된 확장 함수로 작성한 문서는 그 확장 capability도 반드시 요구한다.

v1에서 format은 general/number/currency/percent만 활성화한다. date는 schema의 확장 예약값이며 `format.date` capability 없이는 편집·저장을 거절한다. 통화 기호와 소수점 locale은 실행 환경 기본값 대신 BGridSheet의 명시적 locale 설정을 사용하고, 수식 원문은 영문 함수명·`.` 소수점·`,` 인자 구분자로 정규화한다. UI 언어가 바뀌어도 저장 수식은 바뀌지 않는다. 서버에서 문서를 검증할 때도 같은 schema·dialect 규칙을 사용한다.

## 6. 문서 변경·저장·재조회 계약

### 6.1 편집 transaction

UI command → 원본 변경 검증 → 참조 변환 → 원본 immutable 반영 및 revision+1 → `onDocumentChange(next, meta)` → 의존 관계 갱신·계산 예약 → 결과 snapshot·affected range 통지 순서다. 동기 계산도 원본 callback과 계산 완료 이벤트의 의미를 분리한다. callback 시점에 기존 결과를 새 revision의 확정 결과로 읽을 수 없으며 `whenCalculated(revision)`으로 대기한다. 한 paste, 한 sort, 한 구조 변경은 한 transaction·한 undo 단위다. 계산 결과 변경만으로 `onDocumentChange`를 다시 호출하지 않는다.

```ts
type SheetOperation =
  | { type: 'set-cells'; sheetId: string; cells: SheetCell[] }
  | { type: 'clear-cells'; sheetId: string; cells: Array<{ rowId: string; columnId: string }> }
  | { type: 'insert-axis'; sheetId: string; axis: 'row' | 'column'; beforeId: string | null; items: SheetAxis[] }
  | { type: 'delete-axis'; sheetId: string; axis: 'row' | 'column'; ids: string[] }
  | { type: 'resize-axis'; sheetId: string; axis: 'row' | 'column'; id: string; size: number }
  | { type: 'sort-range'; sheetId: string; range: SheetRange; keys: Array<{ columnId: string; direction: 'asc' | 'desc' }> }
  | { type: 'set-filter'; sheetId: string; filter: SheetFilter | null };
```

Operation은 시트 내부 타입이며 기존 BGrid가 해석하지 않는다. 범용 command bus로 공개하지 않는다. 향후 freeze/hide/merge 명령은 capability별 tagged operation으로 추가한다. 모든 operation은 document id·base revision을 가진 transaction envelope에서 실행하고 stale base는 적용하지 않는다. undo용 inverse 데이터는 런타임이 캡처하며 사용자가 직접 구성하지 않는다. revision은 undo해도 증가한다. 한 transaction의 일부만 적용하는 방식은 v1에서 제공하지 않는다.

### 6.2 controlled 상태

부모는 callback에서 즉시 `setDocument(next)`를 실행하고 별도 debounce/queue로 서버에 저장한다. callback의 반환 Promise를 기다려 편집을 잠그지 않는다. 한 runtime은 현재 React commit 사이의 연속 입력을 로컬 pending transaction으로 순서대로 처리하되, 부모가 다음 render에서 최신 pending document를 반영해야 한다.

같은 id·revision의 동일 snapshot 재전달은 acknowledgment이며 재초기화하지 않는다. 같은 id·revision인데 내용이 다른 문서는 `REVISION_COLLISION`이다. 이전 revision을 재전달하여 pending 편집을 덮어쓰는 경우 `STALE_DOCUMENT`로 편집을 멈추고 원본과 draft를 보존한다. 내용 동일성 검사는 document 교체 시 수행하고 셀 render마다 전체 JSON hash를 계산하지 않는다.

입력 draft의 매 글자마다 문서를 복제하거나 callback을 호출하지 않는다. 확정 transaction에서 변경된 record만 새로 만들고 나머지는 구조 공유한다. public cells가 배열이므로 snapshot당 배열의 얕은 복사 O(populated cells)는 남는다. runtime index lookup과 증분 계산은 이 비용과 구분한다. batch paste는 한 번만 snapshot을 만들고, 외부 JSON 직렬화는 앱이 debounce된 저장 시점에 한다. 이 비용이 prototype의 기술 검증 목표를 넘으면 공개 이전에 chunked snapshot 형식 또는 controller 소유 상태 API를 재검토한다. 배열 형식으로 무제한 문서의 상수 시간 편집을 약속하지 않는다.

셀 lookup은 배열 전체 검색 대신 별도 index를 사용하고 undo는 전체 snapshot 대신 inverse operation을 저장한다. 기본 history 제안 한도는 100 transaction/32 MiB이며 오래된 history부터 해제한다. 단일 명령의 inverse가 한도를 초과하면 실행 전에 거절하고 사용자에게 이유를 알린다. 부모 callback이 throw하거나 최신 상태를 반영하지 않으면 로컬 원본과 draft를 보존하고 `DOCUMENT_CHANGE_CALLBACK_FAILED` 또는 stale 상태를 알린다. 이 경우 새 편집을 멈추고 앱의 복구를 기다린다.

더 높은 revision의 외부 문서가 들어오면 편집 중이지 않을 때 validation 후 원자적으로 교체하고 로컬 undo history를 비운다. draft/pending transaction이 있으면 `onDocumentConflict` prop으로 알리고 자동 병합하지 않는다. 앱은 로컬 저장 후 교체 또는 명시적 discard 후 교체를 고른다. v1은 공동 편집·자동 충돌 해결을 지원하지 않는다.

`SheetDocumentConflict`에는 documentId, reason, currentDocument, incomingDocument, draft 유무를 전달한다. callback은 승인 함수가 아니며 호출만으로 데이터를 교체하지 않는다. `ref.resolveDocumentConflict({ action: 'keep-local' | 'accept-incoming', discardDraft?: boolean })`를 앱의 명시적 처리 경로로 제공한다. 다른 id로 바꾸는 경우에는 draft 확인 후 앱이 새 key로 remount한다. callback 미설정 시 conflict surface에서 편집을 멈추고 두 snapshot을 보존한다. UI가 응답이 없다고 임의 discard하지 않는다.

### 6.3 서버 저장

기본 서버 저장은 전체 snapshot + 서버 ETag/버전 조건이다. 클라이언트 revision은 로컬 변경 순서이며 서버 동시성 보장의 대체물이 아니다. 서버 응답으로 해당 요청 이전 snapshot을 UI에 다시 주입하지 않는다. 저장 성공 여부는 앱이 별도 관리한다. 저장 실패는 로컬 문서를 보존하고 재시도할 수 있게 한다. 사용자는 미저장 상태를 식별할 수 있어야 한다.

큰 문서의 후속 확장에서는 `getChangesSince(revision)` 같은 시트 전용 API로 operation batch를 전송할 수 있다. 서버가 base revision을 거절하면 snapshot 교환·충돌 처리를 한다. history 보관 한도를 넘었으면 snapshot 저장으로 전환한다. 첫 출시의 필수 저장 경로는 snapshot이며 patch 저장 API는 v1 공개 계약에 포함하지 않는다. 실제 요구가 있을 때 별도 capability로 구현한다.

API 데이터를 가져오는 helper는 `createSpreadsheetDocument({ rows, columns })`처럼 명시적 변환으로 제공한다. 이후 재조회는 새 문서를 만드는 사용자 동작이다. 문서의 새 id가 기존 시트 편집을 암묵적으로 대체하지 않는다. 외부 데이터 재바인딩은 별도 기능이며 A1 문서 semantics와 섞지 않는다.

## 7. 주소·범위와 후속 정렬·필터의 의미

### 7.1 주소

A1은 논리 rows[0] × columns[0]이다. 화면에 보이는 첫 행이나 DOM의 첫 td가 아니다. 숨김·필터·viewport 밖 여부와 무관하게 주소를 유지한다. 헤더는 데이터가 아니며 1/A부터 시작한다. 기존 grid의 visible/source 매핑 대신 시트용 logical/rendered 매핑을 별도 관리한다.

row/column id는 구조 요소의 identity다. sort-range는 해당 범위의 셀 내용을 재배치하며 축 id와 row size를 재정렬하지 않는다. 셀에 저장된 rowId는 업무 record id가 아니다. 따라서 A1을 rowId에 고정한 뒤 원래 값을 따라가게 하는 설계는 사용하지 않는다.

범위는 parse된 두 endpoint와 상대·절대 축 정보를 가진다. 문자열 정규식 치환으로 주소를 바꾸지 않는다. 수식 원문은 저장하고 AST·resolved reference는 캐시한다. 모든 구조 명령은 모든 관련 수식에 일관된 변환을 적용한 뒤 원자적으로 확정한다. 첫 제공 dialect는 동일 시트 A1만 지원하고 sheet qualifier·named range는 미지원 진단을 한다.

### 7.2 동작표

아래 표는 정식 기능 후보의 의미를 고정한다. copy 외의 구조 변경·정렬·필터·SUBTOTAL은 P0 prototype에서 제외하며, 미지원 command를 숨기거나 비활성화한다.

| 동작 | v1 계약 |
| --- | --- |
| 복사 | 이동량만큼 상대 축 이동, `$` 축 유지 |
| 일반 셀 이동(cut) | 첫 출시에서는 미지원; copy+clear로 흉내 내지 않음 |
| 행 삽입 | 기존 셀 주소 이동에 맞춰 참조 변환; 범위 시작 이전/시작 위치에 삽입하면 기존 대상 범위가 이동, 범위 내부 삽입은 범위 확장, 끝 다음 위치는 확장하지 않음 |
| 열 삽입 | 행 삽입과 같은 축별 규칙 |
| 행·열 삭제 | 남은 범위는 축소; 단일 대상 또는 범위 전체가 사라지면 `#REF!` |
| 절대 참조 + 구조 변경 | `$`는 복사 시 고정을 뜻함; 삽입·삭제로 기존 대상이 이동하면 절대 주소도 변환 |
| 정렬 | 선택 범위 셀을 안정 정렬; 범위 안 수식도 이동하며 동일 시트 상대 참조를 이동량만큼 보정 |
| 정렬 범위 밖 수식 | 기존 주소를 유지; 해당 주소에 새로 위치한 값을 읽음 |
| 필터 | 행을 숨김; 주소·원본 셀을 삭제하거나 압축하지 않음 |
| `SUM` | 필터·수동 숨김 행 모두 포함 |
| `SUBTOTAL(9, ...)` | 필터 제외 행 무시, 수동 숨김 행 포함, 중첩 SUBTOTAL 제외 |
| `SUBTOTAL(109, ...)` | 필터 제외·수동 숨김 행 무시, 중첩 SUBTOTAL 제외 |
| 열 숨김 | 논리 주소 유지; SUBTOTAL의 행 제외 규칙을 열에 임의 적용하지 않음 |

정렬은 데이터가 있는 명시적 사각 범위만 받는다. 헤더 포함 여부를 사용자에게 표시하고 자동 추측하지 않는다. 필터 활성 범위, 병합 범위, 지원하지 않는 formula spill과 겹치는 정렬은 첫 출시에서 차단한다. 계산 중인 stale snapshot으로 sort/filter 결과를 확정하지 않는다. 값이 바뀌었다고 자동 재정렬하지 않으며 사용자가 명령을 다시 실행한다.

정렬로 formula-relative-reference가 범위 밖으로 이동할 수 있으므로 변경 전 미리보기와 undo를 제공한다. 상대 참조를 보정한 결과 document 밖이면 `#REF!`다. 이는 모든 Excel 정렬 특수 사례를 완전히 재현한다는 약속이 아니며, 지원 조합을 명시하고 golden fixture로 고정한다.

정렬 값은 최신 계산 snapshot 기준이며 동률은 기존 순서를 유지한다. 서로 다른 타입은 숫자 → 문자열 → boolean → 오류 → 빈 셀 순서로 두고, 문자열은 명시적 locale comparator를 사용한다. 내림차순에도 오류·빈 셀은 마지막에 둔다. 정렬 중 계산 결과로 순서가 다시 바뀌는 반복 정렬은 하지 않는다.

필터는 일반 값 변경 시 조건을 다시 평가한다. 계산된 값으로 filter mask를 만들고 visibility에 의존하는 SUBTOTAL을 재계산한다. 필터 predicate가 참조하는 수식이 해당 mask에 다시 의존하면 `FILTER_DEPENDENCY_CYCLE`로 변경을 거절하고 이전 mask·문서를 보존한다. 필터 조건을 임의 반복 평가하여 수렴을 기대하지 않는다. 필터 변경은 document transaction이고 계산 결과 갱신은 transaction이 아니다.

모든 행 또는 모든 열을 삭제하여 시트가 0×N/N×0이 되는 명령은 첫 출시에서 거절한다. 전체 내용을 비우려면 clear-cells를 사용한다. hidden/filter로 화면에 행이 하나도 없어도 논리 시트는 유지하며 헤더와 필터 해제 동작을 제공한다.

## 8. 수식 계산과 확장

### 8.1 엔진 인터페이스

계산 엔진은 BGridSheet 내부 adapter 뒤에 두고 기존 BGrid에서는 참조하지 않는다. P0는 MIT 라이선스의 `fast-formula-parser@1.0.19`를 dev dependency로 고정하고 좁은 adapter로 연결한다. 빈 셀·SUM/AVERAGE 오류 전파 차이는 adapter에서 정규화하고 fixture로 검증한다. 정식 엔진 채택은 미확정이다. 선정 gate에서는 배포 라이선스·런타임 비용·지원 문법·참조 변환·증분 계산·오류·작업 중단·Worker 가능성을 확인하고, 아래 계약 fixture를 실행한다. 엔진 교체 시 dialect와 저장 수식의 의미를 바꾸지 않는다.

```text
validate/parse(expression, dialect)
applyTransaction(changes, structureTransforms)
calculate({ documentRevision, generation, signal })
getCellResult(address) → value | formula-error | pending
getFunctionMetadata() → installed function names / syntax / arguments
transformReferences(expression, operation) → transformed expression
dispose()
```

결과 snapshot에는 documentRevision과 계산 generation을 넣는다. 오래된 worker 응답은 폐기한다. 값을 읽는 경로와 engine이 별도로 계산한 값이 어긋나지 않게 immutable result snapshot을 사용한다. callback이나 React renderer가 수식 평가 중 호출되지 않는다.

### 8.2 첫 제공 함수와 오류

정식 후보 함수는 SUM, AVERAGE, MIN, MAX, COUNT, IF, ROUND, SUBTOTAL이다. P0 prototype의 필수 함수는 SUM, AVERAGE, IF만이다. 기본 사칙연산·비교·괄호·문자열·boolean과 동일 시트 range, 상대/절대/혼합 주소를 함께 제공한다. IF의 선택되지 않은 분기는 평가하지 않는 계약을 포함한다. 빈 값·오류·문자열·불리언의 범위 내 변환 규칙은 엔진 후보와 별개인 dialect fixture로 정의한다.

미지원 함수 `#NAME?`, 참조 오류 `#REF!`, 값 오류 `#VALUE!`, 0 나눗셈 `#DIV/0!`, 순환 참조 `#CYCLE!`를 구조화된 error와 화면 문자열로 구분한다. 순환은 단순 DAG 전제로 버리지 않고 strongly connected component를 진단하며 독립 셀의 계산은 계속한다. 계산 실패를 0이나 빈 문자열로 조용히 바꾸지 않는다.

엔진 후보가 결정되어도 다음 최소 dialect 의미는 바꾸지 않는다. 이 표의 동작을 adapter가 재현하지 못하면 후보를 채택하지 않는다.

| 항목 | `bgrid-a1-v1` 기본 계약 |
| --- | --- |
| 숫자 | IEEE 754 finite number; decimal 정밀도 엔진을 자동 적용하지 않음 |
| 입력 값 해석 | 일반 입력은 공백 없는 invariant 숫자·TRUE/FALSE를 타입 변환, 그 외 문자열; 천 단위 comma·날짜 자동 해석 안 함 |
| 산술 연산의 blank/null | 0으로 취급하지만 원본 저장값은 구분 |
| 산술 연산의 boolean | TRUE=1, FALSE=0 |
| 산술 연산의 문자열 | invariant 숫자 문자열만 변환, 나머지 `#VALUE!` |
| SUM/AVERAGE/MIN/MAX의 참조·범위 | 숫자 셀만 집계; 문자열·boolean·blank·null은 제외, 오류 셀은 전파 |
| 위 함수의 직접 literal 인자 | 숫자는 포함, boolean·숫자 문자열은 숫자로 변환; 그 외 문자열은 `#VALUE!` |
| COUNT | 범위에서는 숫자 셀만 세고 오류·그 외 타입 제외; 직접 literal의 boolean·숫자 문자열은 포함하고 그 외 문자열·오류는 제외 |
| 숫자가 없는 집계 | SUM/COUNT/MIN/MAX는 0, AVERAGE는 `#DIV/0!` |
| IF | 조건 변환과 선택된 분기만 평가; 잠재적 참조 graph의 순환 검사는 별도이며 비선택 분기의 직접 순환도 허용하지 않음 |
| ROUND | 인자 자리 수로 반올림, 정확히 중간인 값은 0에서 먼 방향; 부동소수점 경계는 fixture로 고정 |
| 숫자 overflow | Infinity를 저장·표시하지 않고 `#NUM!` |

reference 인자와 literal 인자의 변환 차이를 보존하기 위해 파서/엔진은 인자의 출처를 유지한다. locale 변화로 숫자 문자열·함수 구분자가 달라지지 않는다. 첫 제공은 desktop 단일 locale 입력을 명시 설정하며, 지역화된 수식 문법은 별도 capability다.

입력 도중의 미완성 수식은 draft에만 둔다. 문법 오류는 확정을 막고 오류 위치를 안내한다. 문법은 맞지만 미지원 함수나 순환인 수식은 오류 결과와 원문을 저장할 수 있다. 저장된 JSON에 미완성 문법이 있으면 validator가 document load 오류로 알려 원본을 보존한다.

숫자·문자열 계산을 `eval`/`new Function`으로 실행하지 않는다. 기본 함수는 동기적·결정적이고 외부 network·현재 시간·random을 읽지 않는다. 향후 사용자 함수는 이름·버전·인자 metadata·계산 구현을 명시 등록하고 document에는 JavaScript를 저장하지 않는다. 필요한 함수 pack과 버전 의미는 requiredCapabilities/dialect로 검증한다.

### 8.3 성능·제한

셀 저장은 sparse이고 dependency index는 실제 사용한 셀·범위 단위로 구성한다. `A:A` 전체 열·`1:1` 전체 행 참조는 첫 제공에서 거절하여 무한 크기 확장을 방지한다. range마다 모든 빈 셀을 graph node로 materialize하지 않는다. 실제 셀 재계산·렌더 invalidation을 구분하고 변경과 무관한 셀을 모두 재계산하지 않는다.

계산·원본 transaction이 비동기일 때 pending 결과를 명시 표시하고 새 원본과 이전 결과를 같은 확정 값처럼 내보내지 않는다. copy/export는 해당 revision 계산 완료를 기다리거나 취소 가능한 대기 UI를 제공한다. Worker는 필요성을 측정한 후 선택 subpath로 제공하며 엔진·문서의 동일 사본을 main/worker에서 불필요하게 이중 유지하지 않는다.

초기 검증 한도는 시트 1개, 행 10,000개, 열 50개, populated cell 50,000개, formula cell 5,000개, 붙여넣기 10,000셀, 수식 길이 8,192자로 제안한다. 이는 이미 측정된 지원 한도가 아니다. graph 평가 노드 수·깊이·batch 시간 제한과 취소를 포함해 프로토타입에서 확정한다. 한도를 넘는 문서는 부분 로드 후 저장하지 않고 실패 이유를 안내한다.

## 9. 사용자 입력과 사용성 계약

### 9.1 한 편집 세션 안의 상태

BGridSheet는 기본적으로 한 줄 수식 입력줄과 좌표 표시를 제공한다. 셀 inline editor와 입력줄은 같은 draft/caret controller를 공유하며 서로 다른 편집 세션을 만들지 않는다. 긴 수식의 여러 줄 패널은 별도 선택 기능이다. 읽기 전용에서도 좌표와 원문을 조회할 수 있다.

```text
┌──────┬────┬────────────────────────────────────┐
│ C4   │ fx │ =SUM(A1:B3)                        │
├──────┴────┴────────────────────────────────────┤
│       A        B        C                      │
│ 1    [참조 범위 강조]                          │
│ 2                                              │
│ 3                                              │
│ 4                     [편집 중]                │
│                       SUM(number1, [number2])  │
└────────────────────────────────────────────────┘
```

수식 후보는 editor 가까이에 배치하고 viewport·고정 영역·모달 scale을 반영한다. 목록이 grid root 밖 portal로 나가도 draft owner는 유지한다. 초기 사용자 실험에서 수식 입력줄의 필요성을 확인하되 원문 조회 경로 자체는 제거하지 않는다.

```text
탐색 → 일반 편집 → 수식 편집
                    ├─ 함수 후보 선택
                    ├─ 인자 안내
                    └─ 참조 범위 선택 → 수식 편집
확정 → 하나의 transaction → 탐색
취소 → 원래 값 유지 → 탐색
```

함수 목록·인자 안내·참조 선택은 서로 다른 editor를 mount하는 동작이 아니라 같은 draft/caret를 공유하는 하위 상태다. `=`로 진입하되 함수 선택을 강제하지 않는다. `=A1+B1` 직접 입력·붙여넣기도 가능하다. 일반 숫자는 숫자로, 앞 apostrophe가 있는 입력은 문자로 저장한다. 공백·숫자·날짜 자동 해석은 dialect 및 locale 입력 policy에서 한 가지 규칙으로 고정한다.

| 입력/행동 | 우선 동작 |
| --- | --- |
| 후보 목록의 ↑/↓ | 후보 이동; 셀 이동 없음 |
| 후보가 선택된 Tab | 함수명과 `(` 삽입; 셀 저장·이동 없음 |
| 후보가 닫힌 Tab | 완성된 입력 확정 후 다음 셀; Shift+Tab은 이전 셀 |
| Enter | 문법 유효하면 확정; IME 조합 중이면 조합에만 사용 |
| Escape | 후보가 열려 있으면 후보 닫기; 참조 drag 중이면 해당 drag만 취소; 그 외 전체 편집 취소 |
| 일반 수식 편집의 ←/→ | caret 이동 |
| 수식 편집 중 F2 | 명시적 참조 선택으로 전환; 참조 선택 중 다시 F2는 caret 편집으로 복귀 |
| 참조 선택 중 방향키/Shift+방향키 | 참조 셀 이동/범위 확장; Enter는 참조 삽입 후 caret 복귀이며 전체 수식 확정이 아님 |
| 함수 인자 자리에서 셀 클릭·drag | 입력 위치에 참조 삽입/갱신; 편집 원점과 draft 유지 |
| 수식 문자열 리터럴 내부에서 셀 클릭 | 참조 삽입하지 않음; editor에 머물도록 안내 |
| 시트 바깥 클릭 | 문법 유효하면 확정; 오류면 draft 유지·진단 표시 |
| Tab/Enter가 문법 오류를 만남 | 데이터 변경 없이 오류 위치 안내·포커스 유지 |

참조 선택은 parser가 참조/값을 받을 수 있는 위치 또는 이미 선택한 reference token에서만 활성화한다. 일반 caret 이동과 화살표를 이용한 셀 참조 선택을 암묵적으로 섞지 않는다. 첫 제공의 참조 선택은 pointer/키보드의 명시적 참조 선택 명령으로 시작하고, 키보드 사용자도 범위를 선택·확정할 수 있게 한다. 입력 위치 바로 뒤의 기존 reference token은 대체하고 다른 인자는 덮어쓰지 않는다.

F2는 탐색 중에는 기존 수식을 유지한 편집 시작, 편집 중에는 caret/reference 선택 전환으로 구분한다. 시스템 기능키 설정에 따라 Fn+F2가 필요할 수 있으며 화면에 현재 입력 상태를 표시한다. draft 안의 Ctrl/Cmd+Z는 입력 자체의 undo, 탐색 상태의 Ctrl/Cmd+Z는 마지막 문서 transaction undo다. 상태 우선순위가 다른 동작을 동시에 실행하지 않는다.

참조별 테두리·토큰 색상을 매칭하고 색 이외의 번호·범위 문자열을 함께 표시한다. 기존 activeCell과 referenceRanges는 독립 상태다. pointer capture·auto scroll·고정 영역을 넘는 선택 중 editor blur로 저장·취소하지 않는다. 공통 portal 안의 함수 목록 클릭도 외부 클릭으로 처리하지 않는다.

### 9.2 접근성·입력 호환

자동완성은 combobox/listbox 관계, 현재 후보와 인자를 읽는 제한된 aria-live, 키보드 전용 선택을 제공한다. 읽기 전용은 값 변경을 차단하되 선택·복사·수식 조회는 가능하다. readOnly는 보안 권한 경계가 아니며 저장 권한은 앱·서버가 관리한다.

한글 조합의 시작·완료, 229 keyCode, composition 중 blur, 자동완성 선택, 모바일 가상 키보드를 구분한다. 1차 지원은 desktop Chrome/Edge 최신 안정판과 macOS Safari 최신 안정판이며 접근성 확인은 VoiceOver 또는 NVDA 한 환경 이상에서 수행한다. 모바일은 첫 출시 지원을 주장하지 않고 별도 검증한다.

### 9.3 클립보드

브라우저의 임의 custom MIME 지원을 전제하지 않는다. 기본 copy는 외부 호환 `text/plain` 결과 TSV와 가능한 경우 HTML table이다. 지원되는 copy/paste event의 HTML table에는 불투명한 copy token만 실어 보낸다. HTML은 token과 표 값을 읽는 데이터로만 parse하고 DOM에 주입하지 않는다. 같은 runtime/browser session의 내부 copy는 크기 제한된 메모리 clipboard에 원문·원점·document id·revision과 plain-text fingerprint를 저장한다. paste 시 native token과 text fingerprint가 모두 유효한 내부 buffer에 일치할 때만 수식 이동을 적용한다. 일치하지 않으면 값 붙여넣기로 처리한다.

내부 token을 브라우저가 전달하지 못하는 경우 동일 텍스트라는 이유만으로 stale 수식을 복원하지 않는다. 이때 명시적 ‘수식 붙여넣기’ command로 현재 유효한 내부 buffer를 선택하거나 값 붙여넣기로 제한한다. v1 수식 보존은 같은 문서·같은 runtime 안에서만 지원하고 문서 간/인스턴스 간 copy는 값 붙여넣기로 안내한다. 후속 cross-document capability는 payload 전달·dialect·문서별 origin을 별도 검증해야 한다. 앱 재시작·다른 탭·외부 프로그램까지 수식 보존을 약속하지 않는다. 향후 명시적 JSON clipboard format은 progressive enhancement로 추가한다.

다중 셀 paste는 전체 검증 후 한 번에 적용하고 부분 성공하지 않는다. ‘값만 붙여넣기’는 계산 결과의 타입을 사용하며 오류 결과는 원문 수식으로 복원하지 않는다. copy 당시 값을 사용하고 붙여넣기 시 재조회하지 않는다. cut과 drag-fill은 첫 출시에서 제공하지 않는다.

지원 브라우저에서 일반 Ctrl/Cmd+C→V로 내부 수식을 보존할 수 있는지 prototype의 실제 브라우저 단계에서 필수 확인한다. token 소실 시 fallback을 조용히 적용하지 않고 ‘값으로 붙여넣음’ 상태와 명시적 수식 붙여넣기 동작을 제공한다. 정상적인 내부 복사가 계속 우회 메뉴를 요구한다면 copy 과제 실패로 판단하고 정식 제공을 중단한다. clipboard buffer는 인스턴스 해제·문서 교체·행렬 구조 변경·새 내부 copy에서 폐기하며 cross-tab 또는 전역 인스턴스 registry를 자동 생성하지 않는다. 일반 값 편집 후에도 copy 당시 payload는 유지한다.

## 10. 기존 코드 재사용: 공통 코어 추출을 선행하지 않기

### 10.1 우선순위별 재사용

| 기존 구현 | 우선 접근 | 변경 범위 |
| --- | --- | --- |
| `getVisibleScrollableRowRange`, `virtualScrollWindow`, 좌표 도구 | 순수 함수 직접 사용 | 기존 의미·signature 유지 |
| `cellSelectionGeometry`, `rowHeightMetrics` | 시트 배열/좌표를 호출부에서 연결 | 수식 참조 색상은 sheet 전용 overlay |
| selection overlay의 표시 구조 | 의존성 없는 컴포넌트면 직접 사용 | 불가능하면 작은 sheet overlay로 실험 |
| `CustomScrollbar`, track/button | native scroll로 시작; props만으로 가능한 경우 후속 재사용 | 기존 scrollbar/store 구조는 수정하지 않음 |
| `EditorPortalRoot`, theme sync | DOM·theme helper 재사용 가능성 확인 | sheet 편집 정책은 별도 소유 |
| `TableHead*`, `TableBody*`, `TableBodyRow`, `TableBodyCell` | 실제 결합 비용을 prototype에서 조사 | 직접 재사용을 필수 조건으로 두지 않음 |
| `CellTextEditorGateway` | IME/focus 처리 규칙과 테스트를 참조 | 기존 blur/commit 정책 변경 없이 sheet 전용 gateway 구현 |
| `Table.tsx`, `createAppStore.tsx`, `useBodyData` | 기존 BGrid 전용으로 유지 | 범용 controller/adapter를 일괄 추가하지 않음 |
| 필터·검색·컨텍스트 메뉴·editor plugin·export | 기존 기능 그대로 유지 | 이번 도입 때문에 플러그인화하지 않음 |
| 기존 cell merge | 데이터 그룹별 rowSpan으로 유지 | 시트 사각 병합과 혼용하지 않음 |

재사용률을 목표로 정하지 않는다. 기존 동작에 주는 영향이 작은 코드를 재사용하고, 시트 구현의 의존성을 낮춘다. prototype에서 좁은 view나 입력 wrapper를 일부 중복 작성할 수 있지만 원본 파일과 이유를 변경량 보고에 기록한다. Table 전체 복제, 기존 callback 위장 호출, 기존 store mutation 우회는 허용하지 않는다.

### 10.2 시트 내부 연결

시트 자체 controller가 getDisplayValue, getEditText, commitDraft, reference selection, result invalidation을 함께 소유한다. renderer만 계산값으로 바꾸고 clipboard/save가 다른 원본을 읽는 혼합 구현을 금지한다. 이 메서드는 내부 구현 지점이며 제3자 adapter API로 공개하지 않는다.

시트는 native scrolling·자기 selection·자기 document index로 시작한다. 순수 selection geometry에는 현재 layout과 범위를 공급한다. 열 left는 공통으로 사용 가능한 기존 계산을 그대로 활용하거나 sheet layout 경계에서 한 번 계산한다. 기존 BGrid 열의 left를 시트 코드에서 수정하지 않는다. 고정 열 sentinel 등 기존 계약을 사용하는 공유 컴포넌트에 전달할 때 동일한 규칙을 지킨다.

문서 전체를 가짜 `BGridDataItem[]`로 만들어 기존 저장 흐름에 통과시키지 않는다. sparse 원본과 계산 cache에서 viewport에 필요한 셀만 읽는다. 단일 셀·범위 invalidation과 제어된 snapshot 비용은 §6/8의 계약을 따른다.

### 10.3 기존 코드 변경을 멈추는 기준

1. BGridProps/BGridRef/기존 callback 또는 기본 동작을 바꿔야 하면 중단한다.
2. Table/store를 범용 코어로 교체하거나 다수의 mode 분기를 넣어야 하면 중단한다.
3. 기존 코드 수정이 3개 런타임 파일 또는 변경·추가 150줄을 넘으면 변경량 리뷰 전에는 진행하지 않는다. 순수한 파일 이동도 별도 표시하며 줄 수를 숨기지 않는다. 수치는 검토 경보 기준이지 그 이하의 변경을 안전하다고 인증하는 기준이 아니다.
4. 이 한도에서 재사용이 어려우면 전체 재설계 대신 제한된 시트 전용 view로 UX만 검증하고 정식 renderer 결정은 보류한다.

package export/build 규칙, 신규 파일, 테스트·예제·문서는 위 기존 런타임 파일 한도에서 별도로 집계한다. helper 추출은 기존 signature·동작·테스트를 유지하는 작은 commit 후보로 따로 리뷰한다. 실험 구현에서도 기존 `beautiful-grid/**` 런타임 수정은 0파일/0줄이며 helper 추출도 하지 않았다. 새 view와 adapter는 예제 경로 안에만 있다.

## 11. 기본 번들 및 지연 로딩 계약

### 11.1 현재 측정 기준선

2026-10-23 앞선 설계 작업에서 같은 기준 소스로 `npm run measure:library:bundle` 실행 성공. 이번 문서 수정 때문에 재측정한 수치는 아니다. build는 CJS/ESM/types/manifest를 포함했다. 측정은 dist ESM, browser ES2020, minify, gzip level 9, React/ReactDOM external 기준이다.

| 항목 | 실측 |
| --- | ---: |
| 초기 JS | 64.4 KiB gzip |
| 기본 CSS | 9.2 KiB gzip |
| 초기 JS+CSS | 73.6 KiB gzip |
| 열 이동 지연 chunk | 12.8 KiB gzip |
| toolbox 지연 chunk | 5.9 KiB gzip |
| 검색·컨텍스트 메뉴 지연 chunk | 2.9 KiB gzip |
| 기존 선택 기능 모두 포함 | 95.2 KiB gzip |

반올림된 숫자의 합은 출력 합계와 차이 날 수 있다. site에 저장된 generated metric과 현재 초기 JS 출력은 소수점 1자리에서 차이가 있으므로 실제 실행 결과를 기준으로 한다. 실험의 사이트 빌드에서 generated metric도 재측정·갱신했다. 상세 fixture별 수치는 구현 보고를 따른다.

### 11.2 최소 변경안의 분리 기준

새 dispatcher/registry를 만들지 않으므로 기존 grid-only 소비자의 초기 JS/CSS 증가 목표는 0이다. 시트·engine·worker·sheet CSS 입력이 root graph에 들어오지 않아야 한다. 같은 lockfile/toolchain로 rounding 전 byte 수를 비교한다. 증가가 발견되면 이유를 검토하기 전에는 통과로 처리하지 않는다. 이전 설계의 dispatcher 증가 허용 예산은 사용하지 않는다.

| 소비자 fixture | 확인 |
| --- | --- |
| 기존 grid-only ESM | spreadsheet/engine/sheet CSS 입력 0개, 기존 lazy chunk 유지, 초기 JS/CSS 증가 없음 목표 |
| 기존 CJS require | require.cache에 spreadsheet/engine 없음, 기존 root export·editor subpath 유지 |
| grid-only TypeScript | root declaration이 시트·engine type을 참조하지 않음 |
| sheet-only | BGridSheet+engine+기본/시트 CSS 총합을 별도 공개 |
| 두 컴포넌트 동시 사용 | 공통 코드 중복과 grid-only 대비 추가 비용 측정; 추가 ≤100 KiB gzip은 미실측 제안 목표 |
| lazy sheet route | 화면 진입 전 sheet/engine 다운로드 없음 |
| 설치 용량 | 같은 npm package에 들어간 dependency·asset의 설치 증가를 브라우저 번들과 별도로 기록 |

현재 script의 100 KiB notice와 generated metric mismatch는 실패 gate가 아니다. 향후 구현에서는 실제 dependency graph·budget 위반 시 nonzero로 종료하는 소비자 검사를 추가한다. CSS가 분리되었더라도 default CSS import에서 시트 선택자·asset을 따라오게 만들지 않는다.

### 11.3 명시적 로딩

앱이 BGridSheet를 직접 import한 화면에는 시트 비용이 포함된다. 앱 첫 화면을 가볍게 하려면 시트 화면 전체를 React.lazy/route chunk로 분리한다. 기존 BGrid가 자동으로 시트 구현을 불러오지 않는다. loading·오류·재시도는 그 화면 경계에서 다룬다.

시트 JS는 top-level DOM 작업이 없어야 하고 CSS는 명시 import한다. `bgrid-spreadsheet-*`와 `--bgrid-sheet-*`는 sheet stylesheet에만 두고 기존 `--bgrid-*` theme 값을 계승한다. 기존 class를 전역 override하지 않는다. nested CSS export가 bundler에서 제거되지 않는지 pack 소비자 검사로 확인한다. 원본 stylesheet 전체 이동은 하지 않는다.

## 12. 기존 사용자 호환과 배포

`BGridProps<T>`, `BGridRef<T>`, `BGridColumn<T>`, `BGridDataItem<T>`, callback·editor·기본값·DOM/CSS·root CJS/ESM/types 경로를 보존한다. 기존 root에 새 sheet overload·mode·ref 슬롯을 넣지 않는다. 이름이 다른 두 컴포넌트의 props와 ref도 독립적으로 export한다.

prototype는 별도 개발 예제에서만 사용하고 기존 예제를 대체하지 않는다. 실험 코드를 npm 공개 API에 export하지 않는다. 통과 후 정식 후보를 검토할 때 새 subpath·types·CSS와 필요한 내부 helper만 작은 변경 단위로 추가한다. 공개 문서에 BGridSheet가 이미 존재하는 것처럼 표시하지 않는다.

| 검증 대상 | 기준 |
| --- | --- |
| 기존 package 소비자 | packed CJS/ESM/types/CSS와 기존 editor packages 실행 |
| 기존 타입 | interface extends, generic wrapper, ref, ComponentProps, callback 추론의 의미 유지 |
| 두 컴포넌트 동시 사용 | 편집·선택·문서·portal 상태 격리 |
| 주요 기존 UI | Frozen, merge, selection, IME, paste, search/export, tree/masterDetail의 해당 경로 회귀 검사 |
| 기존 성능 | 고정 runtime fixture의 입력·scroll·render count·heap 비교 |
| 실제 사용 프로젝트 | 정식 도입 전 최소 2곳의 변경 없는 build·핵심 화면 smoke |

실제 프로젝트 목록·환경은 아직 확인되지 않았다. 새 시트 prototype가 잘 동작한다는 이유로 기존 프로젝트 호환을 통과시킬 수 없다. 기존 API 변경이 필요하면 minimal 범위에서 벗어나므로 진행을 멈추고 별도 판단을 받는다. 롤백은 sheet 화면/신규 import를 제거하는 것으로 가능해야 하며 기존 BGrid 코드에 플러그인을 재등록할 필요가 없어야 한다.

정식 구현 시 README feature guide·새 subpath API 안내·예제·site를 함께 갱신한다. 기존 BGrid Props Reference에 존재하지 않는 mode/plugins를 추가하지 않는다. 현재는 설계 문서만 수정한다.

## 13. 사용성 프로토타입의 범위와 진행 판단

상세 범위·고정 데이터·과제·산출물은 [BGridSheet 프로토타입 계획](./bgrid-sheet-prototype-plan.md)에 정의한다. 후속 승인으로 비배포 prototype를 제작했다. 제작 범위와 남은 검증은 구현 보고에 구분한다.

| 단계 | 범위 | 다음 단계 조건 |
| --- | --- | --- |
| P0 핵심 UX 실험 | 100행×12열, 단일 시트, 실제 수식 입력·다른 행 참조·SUM/AVERAGE/IF·범위 선택·복사·저장/복원 | 핵심 과제 4/5명 무개입 완료, 데이터 손실 0, 기존 코드 변경량 제한 |
| P0 기술 확인 | production 예제, 실제 포커스/IME/native clipboard/scroll, 기존 BGrid 동시 표시, root bundle 확인 | 브라우저·격리·번들·변경량 실패가 없을 것 |
| P1 정식 후보 판단 | 10k×50 성능, 기본 함수 확장, 구조 변경·sort/filter 등의 개별 실험 | P0 결과와 사용자 도입 판단 후 별도 범위 확정 |
| 정식 도입 | 새 subpath 배포·전체 회귀·실제 프로젝트 검사 | 호환성·성능·기능 지원 범위가 검증될 것 |

P0는 화면 모형이나 고정된 계산 결과로 대체하지 않는다. 정렬·필터·SUBTOTAL·행열 삽입/삭제·고정 영역·병합은 P0에서 제외한다. §7의 상세 동작은 후속 기능의 판단 기준이며 P0의 구현 의무가 아니다. prototype에서 지원하지 않는 문서 기능은 분명히 거절하고 손실 없이 원본을 보존한다.

## 14. 검증 계획과 최소 구현 순서

1. 기존 소스·타입·bundle 기준선과 허용 파일 범위를 기록한다.
2. 별도 개발 예제에 작은 sheet 전용 view·controller를 만들고 순수 geometry/scroll helper만 우선 재사용한다.
3. 수식 입력·자동완성·인자 안내·참조 선택·결과/원문 전환을 한 흐름으로 연결한다.
4. copy의 상대/절대 참조, 취소/undo, JSON 저장·복원·읽기 전용을 연결한다.
5. 실제 브라우저와 업무 사용자 과제를 수행하고 사용성·변경량·bundle 보고서를 남긴다.
6. 통과한 경우에만 renderer 재사용 확대와 package export 추가를 별도로 검토한다.

| Gate | 검사 |
| --- | --- |
| M1 | 기존 BGrid API·동작 무변경, 기존 런타임 수정 범위 경보 미초과 |
| M2 | root ESM/CJS/type/CSS 의존 그래프에 시트 코드 없음 |
| M3 | prototype 핵심 사용자 과제·IME·키보드·clipboard·저장 복원 |
| M4 | 문서·수식·결과의 일치, 실패/취소 시 원본 보존 |
| M5 | 기존 BGrid 동시 사용과 다중 인스턴스 격리 |
| M6 | 정식 도입 전 library/site/package 회귀 및 실제 프로젝트 확인 |

브라우저 탐색·QA·스크린샷은 ego-browser를 기본으로 한다. 기존 Playwright 테스트 자산은 회귀 검사로 유지한다. 순수 계산·문서 변환은 unit, callback·수명은 component, focus·geometry·IME는 실제 브라우저에서 검사한다. 문서 수정만 수행한 현재 작업에서 이 미래 구현 gate가 통과했다고 보고하지 않는다.

## 15. 확정 방향과 남은 결정

확정 방향은 기존 BGrid 유지, 같은 package의 BGridSheet 전용 subpath, 시트 내부 document/controller/engine, 의존성 작은 코드 우선 재사용, 전체 플러그인화 제외, 실제 사용성 확인 선행이다.

계산 엔진, 정식 renderer 공유 범위, 대규모 snapshot 성능, 실제 프로젝트·실험 참가자·기기는 실험 전에 또는 결과를 통해 결정해야 한다. 100행 prototype 통과는 10k행 성능·전체 Excel 호환·실제 프로젝트 무회귀의 증거가 아니다.

여러 시트·named range·cut/move·drag-fill·배열 spill·XLSX·공동 편집·사용자 함수 API는 필요가 확인될 때 개별 설계한다. 미래 확장 가능성을 이유로 지금 범용 코어/registry를 만드는 것은 이 안의 범위 밖이다.

## 16. 참고 자료

- 현재 소스: `beautiful-grid/BGrid.tsx`, `beautiful-grid/types.ts`, `beautiful-grid/store/createAppStore.tsx`, `beautiful-grid/components/`, `beautiful-grid/utils/`.
- 패키지·검증: `package.json`, `scripts/create-dist-package-json.mjs`, `scripts/test-library-consumers.mjs`, `scripts/measure-library-bundle.mjs`.
- SpreadJS [수식 입력](https://demo.mescius.co.kr/spreadjs/docs/features/formulas/formulabox), [정렬](https://developer.mescius.com/spreadjs/docs/features/sort-data/sorting), [필터](https://developer.mescius.com/spreadjs/docs/features/rows-columns/filter), [SUBTOTAL](https://developer.mescius.com/spreadjs/docs/formulareference/FormulaFunctions/math-trig-functions/SUBTOTAL): 대화에서 확인한 동작의 참고이며 전체 호환 약속이 아니다.
