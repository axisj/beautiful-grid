/// <reference path="./fast-formula-parser.d.ts" />
import FormulaParser from 'fast-formula-parser';
import { cellKey, contentMap } from './document';
import { COLS, ROWS, references } from './references';
import type { CellResult, Position, SpreadsheetDocument } from './types';

export const FUNCTIONS = [
  { name: 'SUM', signature: 'SUM(number1, [number2], …)', ko: '숫자와 범위의 합계', en: 'Sum numbers and ranges' },
  {
    name: 'AVERAGE',
    signature: 'AVERAGE(number1, [number2], …)',
    ko: '숫자와 범위의 평균',
    en: 'Average numbers and ranges',
  },
  {
    name: 'IF',
    signature: 'IF(condition, value_if_true, value_if_false)',
    ko: '조건에 따라 값 선택',
    en: 'Choose a value based on a condition',
  },
];
const dependencyParser = new FormulaParser.DepParser();
const position = { row: 1, col: 1, sheet: 'Sheet1' };
const unquoted = (expression: string) => expression.replace(/"(?:[^"]|"")*"/g, '""');
export function validateFormula(expression: string): string | null {
  if (!expression.startsWith('=') || expression.length > 2048)
    return 'Invalid formula / 수식 형식을 확인하세요 (≤ 2,048).';
  const source = unquoted(expression.slice(1));
  // P0 intentionally supports only scalar formulas and bounded A1 ranges.
  if (/[!\[\]{};']/g.test(source.replace(/#(?:REF!|DIV\/0!|VALUE!|NAME\?|N\/A|NUM!|NULL!)/g, '')))
    return 'Unsupported reference syntax / 현재 시트의 A1 참조만 지원합니다.';
  try {
    dependencyParser.parse(expression.slice(1), position);
    return null;
  } catch {
    return 'Incomplete formula / 괄호와 인수를 확인한 뒤 Enter를 누르세요.';
  }
}
function aggregate(args: unknown[], average: boolean): unknown {
  let sum = 0,
    count = 0;
  if (!args.length) return average ? new FormulaParser.FormulaError('#DIV/0!') : 0;
  FormulaParser.FormulaHelpers.flattenParams(args, FormulaParser.Types.NUMBER, true, value => {
    if (value instanceof Error) throw value;
    if (typeof value === 'number') {
      sum += value;
      count++;
    }
  });
  return average ? (count ? sum / count : new FormulaParser.FormulaError('#DIV/0!')) : sum;
}
export function evaluateDocument(document: SpreadsheetDocument): Map<string, CellResult> {
  const contents = contentMap(document);
  const results = new Map<string, CellResult>();
  const visiting = new Set<string>();
  const error = (code: string) => ({ error: code });
  const get = (pos: Position): CellResult => {
    const key = cellKey(pos);
    if (pos.row < 0 || pos.row >= ROWS || pos.col < 0 || pos.col >= COLS) return error('#REF!');
    if (results.has(key)) return results.get(key)!;
    if (visiting.has(key)) return error('#CYCLE!');
    const content = contents.get(key);
    if (!content || content.kind === 'value') {
      const value = content?.value ?? null;
      results.set(key, value);
      return value;
    }
    const expression = content.expression;
    if (validateFormula(expression)) {
      results.set(key, error('#ERROR!'));
      return results.get(key)!;
    }
    const clean = unquoted(expression.slice(1));
    const functions = [...clean.matchAll(/\b([A-Z][A-Z0-9_.]*)\s*\(/gi)].map(match => match[1].toUpperCase());
    if (functions.some(name => !FUNCTIONS.some(fn => fn.name === name))) {
      results.set(key, error('#NAME?'));
      return results.get(key)!;
    }
    visiting.add(key);
    let cycle = false;
    // Resolve the dependency graph before calling the non-reentrant evaluator.
    for (const ref of references(expression)) {
      const from = {
        row: Math.min(ref.range.from.row, ref.range.to.row),
        col: Math.min(ref.range.from.col, ref.range.to.col),
      };
      const to = {
        row: Math.max(ref.range.from.row, ref.range.to.row),
        col: Math.max(ref.range.from.col, ref.range.to.col),
      };
      if (to.row >= ROWS || to.col >= COLS) continue;
      for (let row = from.row; row <= to.row; row++)
        for (let col = from.col; col <= to.col; col++) {
          const value = get({ row, col });
          if (value && typeof value === 'object' && value.error === '#CYCLE!') cycle = true;
        }
    }
    let result: CellResult;
    if (cycle) result = error('#CYCLE!');
    else {
      try {
        const value = parser.parse(expression.slice(1), { ...position, row: pos.row + 1, col: pos.col + 1 });
        result =
          value instanceof Error
            ? error(String((value as Error & { error?: string }).error ?? '#ERROR!'))
            : typeof value === 'number'
            ? Number.isFinite(value)
              ? value
              : error('#NUM!')
            : typeof value === 'string' || typeof value === 'boolean' || value === null
            ? value
            : error('#VALUE!');
      } catch (cause) {
        result = error(cause instanceof FormulaParser.FormulaError ? cause.error : '#ERROR!');
      }
    }
    visiting.delete(key);
    results.set(key, result);
    return result;
  };
  const engineValue = (row: number, col: number): unknown => {
    const value = get({ row: row - 1, col: col - 1 });
    return value && typeof value === 'object' ? new FormulaParser.FormulaError(value.error) : value;
  };
  const parser = new FormulaParser({
    functions: {
      // Normalize the candidate's blank/error behavior at the dialect boundary.
      SUM: (...args: unknown[]) => aggregate(args, false),
      AVERAGE: (...args: unknown[]) => aggregate(args, true),
    },
    onCell: ref => engineValue(ref.row, ref.col),
    onRange: ref => {
      if (ref.from.row < 1 || ref.from.col < 1 || ref.to.row > ROWS || ref.to.col > COLS)
        return [[new FormulaParser.FormulaError('#REF!')]];
      return Array.from({ length: ref.to.row - ref.from.row + 1 }, (_, r) =>
        Array.from({ length: ref.to.col - ref.from.col + 1 }, (_, c) =>
          engineValue(ref.from.row + r, ref.from.col + c),
        ),
      );
    },
  });

  for (const key of contents.keys()) {
    const [row, col] = key.split(':').map(Number);
    get({ row, col });
  }
  return results;
}
export const displayValue = (result?: CellResult) =>
  result && typeof result === 'object'
    ? result.error
    : result == null
    ? ''
    : typeof result === 'boolean'
    ? String(result).toUpperCase()
    : typeof result === 'number'
    ? String(Number(result.toPrecision(12)))
    : result;
