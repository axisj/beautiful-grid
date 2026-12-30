declare module 'fast-formula-parser' {
  interface Reference {
    row: number;
    col: number;
    sheet?: string;
  }
  interface RangeReference {
    from: Reference;
    to: Reference;
    sheet?: string;
  }
  class FormulaError extends Error {
    error: string;
    constructor(error: string);
  }
  export default class FormulaParser {
    static FormulaError: typeof FormulaError;
    static Types: { NUMBER: number };
    static FormulaHelpers: {
      flattenParams: (args: unknown[], type: number, union: boolean, callback: (value: unknown) => void) => void;
    };
    static DepParser: new () => { parse(expression: string, position: Reference): (Reference | RangeReference)[] };
    constructor(config: {
      functions?: Record<string, (...args: unknown[]) => unknown>;
      onCell: (ref: Reference) => unknown;
      onRange: (ref: RangeReference) => unknown[][];
    });
    parse(expression: string, position: Reference): unknown;
  }
}
