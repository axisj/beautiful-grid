import type { CellContent, Position, SheetCell, SpreadsheetDocument } from './types';
import { COLS, ROWS } from './references';

export const cellKey = (pos: Position) => `${pos.row}:${pos.col}`;
export function contentMap(document: SpreadsheetDocument): Map<string, CellContent> {
  const sheet = document.sheets[0];
  const rows = new Map(sheet.rows.map((row, index) => [row.id, index]));
  const cols = new Map(sheet.columns.map((col, index) => [col.id, index]));
  return new Map(
    sheet.cells.map(cell => [cellKey({ row: rows.get(cell.rowId)!, col: cols.get(cell.columnId)! }), cell.content]),
  );
}
export const rawValue = (content?: CellContent) =>
  content?.kind === 'formula' ? content.expression : content?.value == null ? '' : String(content.value);
export const editValue = (content?: CellContent) =>
  content?.kind === 'value' && typeof content.value === 'string' ? `'${content.value}` : rawValue(content);
export function inputContent(text: string): CellContent | undefined {
  if (text === '') return undefined;
  if (text.startsWith("'")) return { kind: 'value', value: text.slice(1) };
  if (text.startsWith('=')) return { kind: 'formula', expression: text };
  if (/^(true|false)$/i.test(text)) return { kind: 'value', value: text.toLowerCase() === 'true' };
  const number = Number(text);
  return { kind: 'value', value: text.trim() !== '' && Number.isFinite(number) ? number : text };
}
export function updateCells(
  document: SpreadsheetDocument,
  changes: { position: Position; content?: CellContent }[],
): SpreadsheetDocument {
  const sheet = document.sheets[0];
  const map = new Map(sheet.cells.map(cell => [`${cell.rowId}:${cell.columnId}`, cell]));
  for (const { position, content } of changes) {
    if (position.row < 0 || position.row >= ROWS || position.col < 0 || position.col >= COLS)
      throw new Error('Cell outside document');
    const text = content?.kind === 'formula' ? content.expression : content?.value;
    if (typeof text === 'string' && text.length > 2048) throw new Error('Cell text exceeds prototype limit (2,048)');
    const rowId = sheet.rows[position.row].id;
    const columnId = sheet.columns[position.col].id;
    if (content) map.set(`${rowId}:${columnId}`, { rowId, columnId, content });
    else map.delete(`${rowId}:${columnId}`);
  }
  return { ...document, revision: document.revision + 1, sheets: [{ ...sheet, cells: [...map.values()] }] };
}
export function createDocument(): SpreadsheetDocument {
  const rows = Array.from({ length: ROWS }, (_, i) => ({ id: `r${i + 1}` }));
  const columns = Array.from({ length: COLS }, (_, i) => ({ id: `c${i + 1}` }));
  const cells: SheetCell[] = rows.flatMap((row, i) => [
    { rowId: row.id, columnId: columns[0].id, content: { kind: 'value' as const, value: i < 3 ? 10 + i * 20 : i + 1 } },
    {
      rowId: row.id,
      columnId: columns[1].id,
      content: { kind: 'value' as const, value: i < 3 ? 20 + i * 20 : (i + 1) * 2 },
    },
    {
      rowId: row.id,
      columnId: columns[2].id,
      content: { kind: 'formula' as const, expression: `=SUM(A${i + 1}:B${i + 1})` },
    },
  ]);
  cells.push(
    { rowId: 'r1', columnId: 'c5', content: { kind: 'value', value: 100 } },
    { rowId: 'r1', columnId: 'c8', content: { kind: 'value', value: '메모 / Notes' } },
  );
  return {
    format: 'beautiful-grid/spreadsheet',
    schemaVersion: 1,
    id: crypto.randomUUID(),
    revision: 0,
    formulaDialect: 'bgrid-a1-v1',
    requiredCapabilities: ['formulas.basic'],
    sheets: [
      {
        id: 'sheet1',
        name: 'Sheet1',
        rows,
        columns,
        cells,
        defaults: { rowHeight: 30, columnWidth: 100 },
        frozen: { rowCount: 0, columnCount: 0 },
      },
    ],
  };
}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Expected an object');
  return value as Record<string, unknown>;
}
function keys(value: Record<string, unknown>, names: string[]) {
  if (Object.keys(value).some(key => !names.includes(key)) || names.some(key => !(key in value)))
    throw new Error('Unsupported or missing document fields');
}
function validId(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(value);
}
/** Validate completely before replacing state. Unknown features are never silently discarded. */
export function parseDocument(json: string): SpreadsheetDocument {
  if (json.length > 1_000_000) throw new Error('Document exceeds prototype limit (1 MB)');
  const doc = object(JSON.parse(json));
  keys(doc, ['format', 'schemaVersion', 'id', 'revision', 'formulaDialect', 'requiredCapabilities', 'sheets']);
  if (
    doc.format !== 'beautiful-grid/spreadsheet' ||
    doc.schemaVersion !== 1 ||
    doc.formulaDialect !== 'bgrid-a1-v1' ||
    !validId(doc.id) ||
    !Number.isSafeInteger(doc.revision) ||
    Number(doc.revision) < 0 ||
    JSON.stringify(doc.requiredCapabilities) !== '["formulas.basic"]' ||
    !Array.isArray(doc.sheets) ||
    doc.sheets.length !== 1
  )
    throw new Error('Unsupported document version or capabilities');
  const sheet = object(doc.sheets[0]);
  keys(sheet, ['id', 'name', 'rows', 'columns', 'cells', 'defaults', 'frozen']);
  if (!validId(sheet.id) || typeof sheet.name !== 'string' || !sheet.name.length || sheet.name.length > 100)
    throw new Error('Invalid sheet identity');
  const axes = (value: unknown, size: number) => {
    if (!Array.isArray(value) || value.length !== size)
      throw new Error(`Prototype requires ${ROWS} rows × ${COLS} columns`);
    const ids = value.map(axis => {
      const item = object(axis);
      keys(item, ['id']);
      if (!validId(item.id)) throw new Error('Invalid axis ID');
      return item.id;
    });
    if (new Set(ids).size !== size) throw new Error('Duplicate axis ID');
    return new Set(ids);
  };
  const rowIds = axes(sheet.rows, ROWS),
    colIds = axes(sheet.columns, COLS);
  const defaults = object(sheet.defaults),
    frozen = object(sheet.frozen);
  keys(defaults, ['rowHeight', 'columnWidth']);
  keys(frozen, ['rowCount', 'columnCount']);
  if (defaults.rowHeight !== 30 || defaults.columnWidth !== 100 || frozen.rowCount !== 0 || frozen.columnCount !== 0)
    throw new Error('Unsupported dimensions or frozen cells');
  if (!Array.isArray(sheet.cells) || sheet.cells.length > ROWS * COLS) throw new Error('Invalid cells');
  const positions = new Set<string>();
  for (const item of sheet.cells) {
    const cell = object(item);
    keys(cell, ['rowId', 'columnId', 'content']);
    if (!rowIds.has(String(cell.rowId)) || !colIds.has(String(cell.columnId)))
      throw new Error('Unknown cell coordinates');
    const key = `${cell.rowId}:${cell.columnId}`;
    if (positions.has(key)) throw new Error('Duplicate cell');
    positions.add(key);
    const content = object(cell.content);
    if (content.kind === 'formula') {
      keys(content, ['kind', 'expression']);
      if (
        typeof content.expression !== 'string' ||
        !content.expression.startsWith('=') ||
        content.expression.length > 2048
      )
        throw new Error('Invalid formula content');
    } else if (content.kind === 'value') {
      keys(content, ['kind', 'value']);
      if (
        content.value !== null &&
        typeof content.value !== 'string' &&
        typeof content.value !== 'boolean' &&
        !(typeof content.value === 'number' && Number.isFinite(content.value))
      )
        throw new Error('Invalid scalar');
      if (typeof content.value === 'string' && content.value.length > 2048)
        throw new Error('Text exceeds prototype limit');
    } else throw new Error('Unsupported cell content');
  }
  return doc as unknown as SpreadsheetDocument;
}
