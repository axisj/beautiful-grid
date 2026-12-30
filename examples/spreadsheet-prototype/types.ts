/** Experimental document contract. Not exported by the published library. */
export type Scalar = string | number | boolean | null;
export type CellContent = { kind: 'value'; value: Scalar } | { kind: 'formula'; expression: string };
export interface SheetCell {
  rowId: string;
  columnId: string;
  content: CellContent;
}
export interface SpreadsheetDocument {
  format: 'beautiful-grid/spreadsheet';
  schemaVersion: 1;
  id: string;
  revision: number;
  formulaDialect: 'bgrid-a1-v1';
  requiredCapabilities: ['formulas.basic'];
  sheets: [
    {
      id: string;
      name: string;
      rows: { id: string }[];
      columns: { id: string }[];
      cells: SheetCell[];
      defaults: { rowHeight: 30; columnWidth: 100 };
      frozen: { rowCount: 0; columnCount: 0 };
    },
  ];
}
export interface Position {
  row: number;
  col: number;
}
export interface Range {
  from: Position;
  to: Position;
}
export type CellResult = Scalar | { error: string };
