import { useState } from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { BGrid } from 'beautiful-grid';
import { BGridSheet } from '../examples/spreadsheet-prototype/BGridSheet';
import {
  cellKey,
  contentMap,
  createDocument,
  inputContent,
  parseDocument,
  updateCells,
} from '../examples/spreadsheet-prototype/document';
import { evaluateDocument, validateFormula } from '../examples/spreadsheet-prototype/engine';
import { parseAddress, references, shiftFormula } from '../examples/spreadsheet-prototype/references';
import { copyRange, pasteRange, readTSV } from '../examples/spreadsheet-prototype/clipboard';
import type { SpreadsheetDocument } from '../examples/spreadsheet-prototype/types';

const write = (doc: SpreadsheetDocument, address: string, text: string) =>
  updateCells(doc, [{ position: parseAddress(address), content: inputContent(text) }]);
const result = (doc: SpreadsheetDocument, address: string) => evaluateDocument(doc).get(cellKey(parseAddress(address)));
afterEach(cleanup);

describe('spreadsheet document and actual calculation adapter', () => {
  it('calculates cross-row formulas and recalculates dependents without serializing results', () => {
    let doc = createDocument();
    doc = write(doc, 'D1', '=SUM(A1:B3)');
    doc = write(doc, 'D2', '=AVERAGE(C1:C3)');
    doc = write(doc, 'D3', '=IF(D1>200,D1*0.1,0)');
    let values = evaluateDocument(doc);
    expect(values.get('0:3')).toBe(210);
    expect(values.get('1:3')).toBe(70);
    expect(values.get('2:3')).toBe(21);
    doc = write(doc, 'A2', '35');
    values = evaluateDocument(doc);
    expect(values.get('1:2')).toBe(75);
    expect(values.get('0:3')).toBe(215);
    expect(values.get('1:3')).toBeCloseTo(215 / 3);
    expect(values.get('2:3')).toBe(21.5);
    const restored = parseDocument(JSON.stringify(doc));
    expect(restored).toEqual(doc);
    expect(evaluateDocument(restored)).toEqual(values);
    expect(JSON.stringify(doc)).not.toContain('cached');
  });
  it('handles absolute/mixed references, strings and distant ranges', () => {
    let doc = write(createDocument(), 'D4', '=SUM(A80:B82)');
    expect(result(doc, 'D4')).toBe(729);
    doc = write(doc, 'F1', '=A1+$E$1');
    expect(result(doc, 'F1')).toBe(110);
    expect(shiftFormula('=A1+$E$1+$A2+B$3+IF(TRUE,"A1",0)', 1, 1)).toBe('=B2+$E$1+$A3+C$3+IF(TRUE,"A1",0)');
    expect(shiftFormula('=A1', -1, 0)).toBe('=#REF!');
    expect(references('=IF(A1="B2",$C$3:D4,"A1""B1")')).toHaveLength(2);
  });
  it('isolates cyclic cells, rejects unsafe functions, and preserves formula errors', () => {
    let doc = write(write(createDocument(), 'D1', '=D2+1'), 'D2', '=D1+1');
    expect(result(doc, 'D1')).toEqual({ error: '#CYCLE!' });
    expect(result(doc, 'C1')).toBe(30);
    doc = write(doc, 'F1', '=1/0');
    expect(result(doc, 'F1')).toEqual({ error: '#DIV/0!' });
    doc = write(doc, 'F1', '=IF(FALSE,1/0,2)');
    expect(result(doc, 'F1')).toBe(2);
    doc = write(doc, 'F1', '=WEBSERVICE("https://example.com")');
    expect(result(doc, 'F1')).toEqual({ error: '#NAME?' });
    doc = write(doc, 'F1', '=M1');
    expect(result(doc, 'F1')).toEqual({ error: '#REF!' });
    expect(validateFormula('=SUM(')).toBeTruthy();
    expect(validateFormula('=SUM(A1:B3))')).toBeTruthy();
    expect(validateFormula('=SUM(A1:B3)')).toBeNull();
    expect(validateFormula('=Sheet1!A1')).toBeTruthy();
  });
  it('excludes empty cells from AVERAGE and rejects oversized paste cells before mutation', () => {
    let doc = write(createDocument(), 'D1', '=AVERAGE(E1:F1)');
    expect(result(doc, 'D1')).toBe(100);
    doc = write(doc, 'D1', '=AVERAGE(G2:G3)');
    expect(result(doc, 'D1')).toEqual({ error: '#DIV/0!' });
    expect(() => write(doc, 'D1', 'x'.repeat(2049))).toThrow();
    expect(result(doc, 'D1')).toEqual({ error: '#DIV/0!' });
  });
  it('propagates referenced errors through SUM and AVERAGE, while IF ignores an unselected error', () => {
    let doc = write(createDocument(), 'F1', '=1/0');
    doc = write(doc, 'D1', '=SUM(E1:F1)');
    expect(result(doc, 'D1')).toEqual({ error: '#DIV/0!' });
    doc = write(doc, 'D1', '=AVERAGE(E1:F1)');
    expect(result(doc, 'D1')).toEqual({ error: '#DIV/0!' });
    doc = write(doc, 'D1', '=IF(FALSE,F1,2)');
    expect(result(doc, 'D1')).toBe(2);
    doc = write(doc, 'D1', '=SUM()');
    expect(result(doc, 'D1')).toBe(0);
  });
  it('keeps explicitly escaped formula-looking values literal', () => {
    const doc = write(createDocument(), 'D1', "'=SUM(A1:B3)");
    expect(result(doc, 'D1')).toBe('=SUM(A1:B3)');
    expect(parseDocument(JSON.stringify(doc))).toEqual(doc);
  });
  it.each([
    (doc: any) => {
      doc.schemaVersion = 2;
    },
    (doc: any) => {
      doc.requiredCapabilities.push('merges');
    },
    (doc: any) => {
      doc.sheets[0].merges = [];
    },
    (doc: any) => {
      doc.sheets[0].cells.push(doc.sheets[0].cells[0]);
    },
    (doc: any) => {
      doc.sheets[0].cells[0].rowId = 'missing';
    },
    (doc: any) => {
      doc.sheets[0].rows[1].id = 'r1';
    },
  ])('rejects unsupported or corrupt documents atomically', mutate => {
    const doc = createDocument(),
      original = JSON.stringify(doc),
      bad = JSON.parse(original);
    mutate(bad);
    expect(() => parseDocument(JSON.stringify(bad))).toThrow();
    expect(JSON.stringify(doc)).toBe(original);
  });
});

describe('clipboard provenance and reference shifting', () => {
  it('copies formulas only with a matching live document token, otherwise pastes values', () => {
    const doc = write(createDocument(), 'F1', '=A1+$E$1'),
      pos = parseAddress('F1');
    const buffer = copyRange(doc.id, { from: pos, to: pos }, contentMap(doc), evaluateDocument(doc));
    const html = `<span data-bgrid-copy="${buffer.token}">110</span>`;
    const paste = pasteRange(buffer.text, html, buffer, doc.id, parseAddress('F2'), false);
    expect(paste[0].content).toEqual({ kind: 'formula', expression: '=A2+$E$1' });
    expect(pasteRange(buffer.text, '', buffer, doc.id, parseAddress('F2'), false)[0].content).toEqual({
      kind: 'value',
      value: 110,
    });
    expect(pasteRange(buffer.text, html, buffer, 'other-document', parseAddress('F2'), false)[0].content).toEqual({
      kind: 'value',
      value: 110,
    });
    expect(pasteRange(buffer.text, html, buffer, doc.id, parseAddress('F2'), true)[0].content).toEqual({
      kind: 'value',
      value: 110,
    });
    expect(pasteRange('=1+1', '', null, doc.id, pos, false)[0].content).toEqual({ kind: 'value', value: '=1+1' });
  });
  it('preserves multiline TSV and refuses partial out-of-bounds pastes', () => {
    expect(readTSV('"a\tb"\t"c""d"\n"x\ny"\t1')).toEqual([
      ['a\tb', 'c"d'],
      ['x\ny', '1'],
    ]);
    expect(() => pasteRange('1\t2', '', null, 'doc', parseAddress('L100'), false)).toThrow();
  });
});

function Harness({ readOnly = false }: { readOnly?: boolean }) {
  const [doc, setDoc] = useState(createDocument);
  return (
    <>
      <button onClick={() => setDoc(createDocument())}>Replace</button>
      <BGridSheet document={doc} onChange={setDoc} readOnly={readOnly} locale='en' />
    </>
  );
}
const cell = (address: string) => window.document.querySelector(`[data-sheet-cell="${address}"]`)!;
const grid = () => screen.getByRole('grid');
const editor = () => screen.getByRole('combobox') as HTMLInputElement;
const enter = () => fireEvent.keyDown(editor(), { key: 'Enter' });
function editCell(address: string, text: string) {
  fireEvent.pointerDown(cell(address), { button: 0 });
  fireEvent.doubleClick(cell(address));
  fireEvent.change(editor(), { target: { value: text, selectionStart: text.length } });
}

describe('spreadsheet interaction controller', () => {
  it('offers functions, commits a formula, recalculates and undoes the transaction', async () => {
    render(<Harness />);
    fireEvent.keyDown(grid(), { key: '=' });
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    fireEvent.change(editor(), { target: { value: '=SU', selectionStart: 3 } });
    fireEvent.keyDown(editor(), { key: 'Tab' });
    expect(editor().value).toBe('=SUM(');
    fireEvent.change(editor(), { target: { value: '=SUM(A1:B3)', selectionStart: 11 } });
    enter();
    await waitFor(() => expect(cell('D1')).toHaveTextContent('210'));
    fireEvent.keyDown(grid(), { key: 'z', ctrlKey: true });
    await waitFor(() => expect(cell('D1')).toBeEmptyDOMElement());
    fireEvent.keyDown(grid(), { key: 'z', ctrlKey: true, shiftKey: true });
    await waitFor(() => expect(cell('D1')).toHaveTextContent('210'));
  });
  it('uses Enter to accept an open function candidate without committing a partial formula', () => {
    render(<Harness />);
    editCell('D1', '=SU');
    enter();
    expect(editor().value).toBe('=SUM(');
    expect(cell('D1')).not.toHaveAttribute('title');
    expect(screen.getByLabelText('Commit edit')).toBeInTheDocument();
  });
  it('inserts a pointer-selected range into the draft and preserves an invalid draft', () => {
    render(<Harness />);
    editCell('D1', '=SUM(');
    editor().setSelectionRange(5, 5);
    fireEvent.pointerDown(cell('A1'), { button: 0, buttons: 1 });
    fireEvent.pointerEnter(cell('B3'), { buttons: 1 });
    fireEvent.pointerUp(cell('B3'));
    expect(editor().value).toBe('=SUM(A1:B3');
    fireEvent.change(editor(), { target: { value: '=SUM(A1:B3)', selectionStart: 11 } });
    enter();
    expect(cell('D1')).toHaveTextContent('210');
    editCell('D1', '=SUM(');
    enter();
    expect(editor().value).toBe('=SUM(');
    expect(screen.getByText(/Incomplete formula/)).toBeInTheDocument();
    fireEvent.keyDown(editor(), { key: 'Escape' });
    expect(cell('D1')).toHaveTextContent('210');
  });
  it('supports keyboard reference picking and protects composition Enter', () => {
    render(<Harness />);
    editCell('D1', '=SUM(');
    editor().setSelectionRange(5, 5);
    fireEvent.keyDown(editor(), { key: 'F2' });
    fireEvent.keyDown(editor(), { key: 'ArrowLeft' });
    fireEvent.keyDown(editor(), { key: 'ArrowLeft' });
    fireEvent.keyDown(editor(), { key: 'ArrowLeft' });
    fireEvent.keyDown(editor(), { key: 'ArrowRight', shiftKey: true });
    expect(editor().value).toBe('=SUM(A1:B1');
    enter();
    fireEvent.change(editor(), { target: { value: '=SUM(A1:B1)', selectionStart: 11 } });
    fireEvent.compositionStart(editor());
    enter();
    expect(cell('D1')).toHaveTextContent('=SUM(A1:B1)');
    fireEvent.compositionEnd(editor());
    enter();
    expect(cell('D1')).toHaveTextContent('30');
  });
  it('preserves a draft across external replacement and blocks overwriting the new document', () => {
    render(<Harness />);
    editCell('D1', '=123');
    fireEvent.click(screen.getByText('Replace'));
    enter();
    expect(editor().value).toBe('=123');
    expect(screen.getByText(/The document was replaced/)).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Cancel edit'));
    expect(cell('D1').textContent).toBe('');
  });
  it('keeps readonly documents unchanged under typing, deletion and paste', () => {
    render(<Harness readOnly />);
    fireEvent.pointerDown(cell('A1'), { button: 0 });
    fireEvent.keyDown(grid(), { key: 'Delete' });
    fireEvent.keyDown(grid(), { key: '=' });
    fireEvent.paste(grid(), { clipboardData: { getData: () => '99' } });
    expect(cell('A1')).toHaveTextContent('10');
    expect(editor()).toHaveAttribute('readonly');
  });
});

describe('instance and host integration', () => {
  it('keeps BGrid and two sheets isolated and downgrades cross-instance clipboard to values', () => {
    function MultipleGrids() {
      const [one, setOne] = useState(createDocument);
      const [two, setTwo] = useState(createDocument);
      return (
        <>
          <section data-testid='one'>
            <BGridSheet document={one} onChange={setOne} locale='en' />
          </section>
          <section data-testid='two'>
            <BGridSheet document={two} onChange={setTwo} locale='en' />
          </section>
          <BGrid
            width={320}
            height={120}
            data={[{ values: { amount: 7 } }]}
            columns={[{ key: 'amount', label: 'API amount', width: 100 }]}
          />
        </>
      );
    }
    render(<MultipleGrids />);
    const one = screen.getByTestId('one'),
      two = screen.getByTestId('two');
    const first = within(one),
      second = within(two);
    fireEvent.doubleClick(one.querySelector('[data-sheet-cell="D1"]')!);
    fireEvent.change(first.getByRole('combobox'), { target: { value: '=SUM(A1:B3)', selectionStart: 11 } });
    fireEvent.keyDown(first.getByRole('combobox'), { key: 'Enter' });
    expect(one.querySelector('[data-sheet-cell="D1"]')).toHaveTextContent('210');
    expect(two.querySelector('[data-sheet-cell="D1"]')).toBeEmptyDOMElement();
    expect(screen.getByText('API amount')).toBeInTheDocument();
    const values = new Map<string, string>();
    fireEvent.pointerDown(one.querySelector('[data-sheet-cell="D1"]')!, { button: 0 });
    fireEvent.copy(first.getByRole('grid'), {
      clipboardData: { setData: (type: string, value: string) => values.set(type, value) },
    });
    fireEvent.paste(second.getByRole('grid'), { clipboardData: { getData: (type: string) => values.get(type) ?? '' } });
    expect(two.querySelector('[data-sheet-cell="D1"]')).toHaveTextContent('210');
    expect(two.querySelector('[data-sheet-cell="D1"]')).not.toHaveAttribute('title');
    fireEvent.click(first.getByRole('button', { name: 'Paste values only' }));
    fireEvent.pointerDown(one.querySelector('[data-sheet-cell="E2"]')!, { button: 0 });
    fireEvent.paste(first.getByRole('grid'), { clipboardData: { getData: (type: string) => values.get(type) ?? '' } });
    expect(one.querySelector('[data-sheet-cell="E2"]')).toHaveTextContent('210');
    expect(one.querySelector('[data-sheet-cell="E2"]')).not.toHaveAttribute('title');
  });
  it('retains an uncommitted draft when readonly is enabled and resumes after it is disabled', () => {
    function Toggle() {
      const [doc, setDoc] = useState(createDocument),
        [readOnly, setReadOnly] = useState(false);
      return (
        <>
          <button onClick={() => setReadOnly(value => !value)}>Toggle readonly</button>
          <BGridSheet document={doc} onChange={setDoc} readOnly={readOnly} locale='en' />
        </>
      );
    }
    render(<Toggle />);
    editCell('D1', '=123');
    fireEvent.click(screen.getByText('Toggle readonly'));
    expect(editor().value).toBe('=123');
    expect(screen.getByLabelText('Commit edit')).toBeDisabled();
    enter();
    expect(cell('D1')).toHaveTextContent('=123');
    fireEvent.click(screen.getByText('Toggle readonly'));
    enter();
    expect(cell('D1')).toHaveTextContent('123');
    expect(cell('D1')).toHaveAttribute('title', '=123');
  });
});
