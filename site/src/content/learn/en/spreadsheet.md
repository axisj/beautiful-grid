---
title: "BGridSheet Experiment (Spreadsheet Preview)"
description: "Try formula suggestions, cross-row references, range picking, and JSON document restoration in an experimental spreadsheet."
category: "advanced"
order: 95
locale: "en"
canonicalPath: "/en/learn/spreadsheet"
demoId: "spreadsheet"
features: ["spreadsheet-experiment", "formulas", "cell-references", "document"]
relatedGuides: ["editing", "cell-navigation"]
relatedApi: []
lastReviewedAt: "2026-10-24"
indexable: true
draft: false
---

## What this experiment explores

**BGridSheet is a local prototype, not yet a published npm API.** Existing `BGrid` keeps its role displaying and editing API-backed rows. This experiment explores a separate component that stores cell coordinates, values, and formulas together as a document. It adds no `mode` or `plugins` prop to BGrid.

The example has 100 rows × 12 columns. Columns A and B hold values; column C contains each row’s SUM formula. Changes stay in page memory. Use **Download JSON** to keep them; refreshing the browser restores the initial fixture.

## Three tasks to try

1. Select D1 and type `=`. Narrow the list with `SU`, then use Tab to insert SUM. Drag A1 through B3, type `)`, and press Enter. The result is **210**.
2. Enter `=AVERAGE(C1:C3)` in D2 and `=IF(D1>200,D1*0.1,0)` in D3. Change A2 to 35: C2 becomes **75**, D1 becomes **215**, and D3 becomes **21.5**.
3. Enter `=A1+$E$1` in F1 and copy it to F2. The formula becomes `=A2+$E$1`, producing **130**. Download JSON, create a new document, and reopen the saved file.

Continue editing in the formula bar above the sheet. Scrolling the editing origin offscreen preserves its draft and address. Values can be numbers, strings, or booleans. A leading apostrophe, as in `'=SUM(A1:B3)`, stores formula-looking text literally.

## Keyboard and reference picking

| Context | Behavior |
| --- | --- |
| Type / F2 on a selected cell | Replace value / edit existing value |
| ↑↓ / Tab·Enter with suggestions open | Choose a candidate / insert function |
| Click or drag cells at an argument position | Insert a cell or range at the caret |
| F2 at an argument position | Start keyboard reference picking |
| Arrows / Shift+Arrows while picking | Move reference / extend range |
| Enter while picking | Return to input; another Enter commits |
| Enter / Tab | Commit and move down / to next column |
| Esc | Close suggestions → leave reference picking → cancel draft |
| Ctrl/Cmd+Z / Shift+Z while navigating | Undo / redo the last 20 transactions |
| Ctrl/Cmd+C / V | Copy formulas with shifted relative references within this sheet |
| Paste values only mode + Ctrl/Cmd+V | Paste calculated values only |

Clipboard data from external apps or other sheet instances is pasted as values. Formula copying requires the same runtime’s source snapshot and opaque clipboard token. Browsers that remove the HTML token fall back to values. Enable **Paste values only** in the toolbar, then use the normal paste shortcut for value-only pasting. Ctrl/Cmd+Shift+V works only when the browser dispatches a paste event. Copy, paste, and undo inside the formula bar follow the native text input behavior.

## Document and persistence

Documents identify `format: "beautiful-grid/spreadsheet"`, `schemaVersion: 1`, and `formulaDialect: "bgrid-a1-v1"`. They contain stable row/column IDs and sparse cell content. Formula text and literal values are distinct. **Calculated results are not saved**; opening a document recalculates them.

This experiment opens exactly one 100 × 12 sheet. Unsupported versions, capabilities or fields, duplicate IDs, and invalid coordinates are rejected before replacing the current document. If a document is replaced during editing, the draft stays available but cannot overwrite the replacement. Copy or cancel it before editing again.

**Simulate save failure** prevents the download and preserves the document. Server persistence and synchronization are not implemented.

## Scope and adoption decision

The supported functions are `SUM`, `AVERAGE`, and `IF`, with arithmetic, comparisons, parentheses, A1 ranges, and relative/absolute/mixed references. Other functions produce `#NAME?`, out-of-bounds references produce `#REF!`, and static cycles produce `#CYCLE!`, including cycles in an unselected IF branch. Syntax errors remain in the draft instead of committing.

Sort, filter, structural edits, merges, freezing, multiple sheets, and XLSX are outside this experiment. The prototype recalculates the populated 100 rows on each committed edit; it does not establish large-sheet performance. It shares the existing theme and example infrastructure while keeping rendering and state independent of BGrid.

Public adoption depends on real user task success and absence of data loss during editing and saving. `beautiful-grid/spreadsheet` is a proposed future entry, not an import path available in the current npm release.

[Third-party licenses: fast-formula-parser and dependencies](/notices/bgrid-sheet-prototype.txt)
