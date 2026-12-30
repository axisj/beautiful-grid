import type { Position, Range } from './types';

export const ROWS = 100;
export const COLS = 12;
export const columnName = (col: number): string => {
  let name = '';
  for (let n = col + 1; n > 0; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  return name;
};
export const address = ({ row, col }: Position) => `${columnName(col)}${row + 1}`;
export const samePosition = (a: Position, b: Position) => a.row === b.row && a.col === b.col;
export const normalizeRange = ({ from, to }: Range): Range => ({
  from: { row: Math.min(from.row, to.row), col: Math.min(from.col, to.col) },
  to: { row: Math.max(from.row, to.row), col: Math.max(from.col, to.col) },
});
export const rangeAddress = (range: Range) => {
  const { from, to } = normalizeRange(range);
  return samePosition(from, to) ? address(from) : `${address(from)}:${address(to)}`;
};
export const inRange = (position: Position, range: Range) => {
  const { from, to } = normalizeRange(range);
  return position.row >= from.row && position.row <= to.row && position.col >= from.col && position.col <= to.col;
};

export interface ReferenceToken {
  start: number;
  end: number;
  text: string;
  range: Range;
}
export function parseAddress(text: string): Position {
  const match = /^\$?([A-Z]+)\$?([1-9]\d*)$/i.exec(text);
  if (!match) throw new Error('Invalid cell address');
  return {
    row: Number(match[2]) - 1,
    col: [...match[1].toUpperCase()].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1,
  };
}
/** Scan outside Excel strings; spans also preserve mixed/absolute references. */
export function references(expression: string): ReferenceToken[] {
  const tokens: ReferenceToken[] = [];
  const pattern =
    /"(?:[^"]|"")*"|(?<![A-Za-z0-9_.])\$?[A-Za-z]{1,3}\$?[1-9]\d*(?::\$?[A-Za-z]{1,3}\$?[1-9]\d*)?(?![A-Za-z0-9_(])/g;
  for (const match of expression.matchAll(pattern)) {
    if (match[0][0] === '"') continue;
    const [first, last = first] = match[0].split(':');
    tokens.push({
      start: match.index!,
      end: match.index! + match[0].length,
      text: match[0],
      range: { from: parseAddress(first), to: parseAddress(last) },
    });
  }
  return tokens;
}
export function shiftFormula(expression: string, rows: number, cols: number): string {
  let result = expression;
  for (const token of references(expression).reverse()) {
    const shifted = token.text
      .split(':')
      .map(part => {
        const match = /^(\$?)([A-Z]+)(\$?)([1-9]\d*)$/i.exec(part)!;
        const pos = parseAddress(part);
        const row = pos.row + (match[3] ? 0 : rows);
        const col = pos.col + (match[1] ? 0 : cols);
        return row < 0 || col < 0 || row >= ROWS || col >= COLS
          ? '#REF!'
          : `${match[1]}${columnName(col)}${match[3]}${row + 1}`;
      })
      .join(':');
    result = result.slice(0, token.start) + shifted + result.slice(token.end);
  }
  return result;
}
export function referenceInsertion(
  expression: string,
  start: number,
  end: number,
): { start: number; end: number } | null {
  if (!expression.startsWith('=')) return null;
  // A collapsed caret at the end of a reference replaces that entire token.
  const token = references(expression).find(ref => start >= ref.start && end <= ref.end);
  if (token) return { start: token.start, end: token.end };
  if (start !== end) return { start, end };
  const prefix = expression.slice(0, start);
  // Do not insert references inside string literals.
  if ((prefix.match(/"/g)?.length ?? 0) % 2) return null;
  return /[=(,+\-*/^<>]&?\s*$/.test(prefix) ? { start, end } : null;
}
