import { cellKey, inputContent } from './document';
import { COLS, ROWS, normalizeRange, shiftFormula } from './references';
import type { CellContent, CellResult, Position, Range } from './types';
import { displayValue } from './engine';

export interface CopyBuffer {
  token: string;
  documentId: string;
  origin: Position;
  contents: (CellContent | undefined)[][];
  text: string;
}
export function copyRange(
  documentId: string,
  range: Range,
  contents: Map<string, CellContent>,
  results: Map<string, CellResult>,
): CopyBuffer {
  const { from, to } = normalizeRange(range);
  const cells = Array.from({ length: to.row - from.row + 1 }, (_, r) =>
    Array.from({ length: to.col - from.col + 1 }, (_, c) =>
      contents.get(cellKey({ row: from.row + r, col: from.col + c })),
    ),
  );
  // TSV supports quoted tabs/newlines, including quotes inside values.
  const quote = (text: string) => (/[\t\n\r"]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text);
  const text = cells
    .map((row, r) =>
      row.map((_, c) => quote(displayValue(results.get(cellKey({ row: from.row + r, col: from.col + c }))))).join('\t'),
    )
    .join('\n');
  return { token: crypto.randomUUID(), documentId, origin: from, contents: cells, text };
}
export function readTSV(text: string): string[][] {
  if (text.length > 100_000) throw new Error('Clipboard exceeds prototype limit');
  const rows: string[][] = [[]];
  let value = '',
    quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '"' && (quoted || value === '')) {
      if (quoted && text[i + 1] === '"') {
        value += '"';
        i++;
      } else quoted = !quoted;
    } else if (!quoted && (char === '\t' || char === '\n' || char === '\r')) {
      rows[rows.length - 1].push(value);
      value = '';
      if (char !== '\t') {
        if (char === '\r' && text[i + 1] === '\n') i++;
        rows.push([]);
      }
    } else value += char;
  }
  if (quoted) throw new Error('Unclosed clipboard quote');
  rows[rows.length - 1].push(value);
  if (rows.length > 1 && rows[rows.length - 1].length === 1 && rows[rows.length - 1][0] === '') rows.pop();
  if (rows.some(row => row.length !== rows[0].length)) throw new Error('Paste a rectangular range');
  return rows;
}
export function pasteRange(
  text: string,
  html: string,
  buffer: CopyBuffer | null,
  documentId: string,
  target: Position,
  valuesOnly: boolean,
) {
  const internal =
    !valuesOnly &&
    buffer?.documentId === documentId &&
    text === buffer.text &&
    html.includes(`data-bgrid-copy="${buffer.token}"`);
  const rows = internal ? buffer.contents : readTSV(text);
  if (target.row + rows.length > ROWS || target.col + rows[0].length > COLS)
    throw new Error('Paste range exceeds document');
  return rows.flatMap((row, r) =>
    row.map((value, c) => {
      let content: CellContent | undefined;
      if (internal) {
        const source = value as CellContent | undefined;
        content =
          source?.kind === 'formula'
            ? {
                kind: 'formula',
                expression: shiftFormula(
                  source.expression,
                  target.row - buffer.origin.row,
                  target.col - buffer.origin.col,
                ),
              }
            : source;
      } else {
        const text = value as string;
        // External clipboard data is values-only; a leading '=' stays literal.
        content = text.startsWith('=') || text.startsWith("'") ? { kind: 'value', value: text } : inputContent(text);
      }
      return { position: { row: target.row + r, col: target.col + c }, content };
    }),
  );
}
