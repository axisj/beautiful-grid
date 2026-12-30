import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ClipboardEvent, KeyboardEvent, PointerEvent } from 'react';
import { cellKey, contentMap, editValue, inputContent, rawValue, updateCells } from './document';
import { displayValue, evaluateDocument, FUNCTIONS, validateFormula } from './engine';
import {
  address,
  COLS,
  columnName,
  inRange,
  rangeAddress,
  referenceInsertion,
  references,
  ROWS,
  samePosition,
} from './references';
import { copyRange, pasteRange } from './clipboard';
import type { CopyBuffer } from './clipboard';
import type { Position, Range, SpreadsheetDocument } from './types';
import './spreadsheet.css';

interface EditSession {
  origin: Position;
  draft: string;
  base: SpreadsheetDocument;
  referenceMode: boolean;
  insertion?: { start: number; end: number };
  reference?: Range;
}
export interface BGridSheetProps {
  document: SpreadsheetDocument;
  onChange: (document: SpreadsheetDocument) => void;
  readOnly?: boolean;
  locale?: 'ko' | 'en';
}
/** Local experimental component. The stable BGrid has no dependency on this module. */
export function BGridSheet({ document, onChange, readOnly = false, locale = 'ko' }: BGridSheetProps) {
  const t = (ko: string, en: string) => (locale === 'en' ? en : ko);
  const [active, setActive] = useState<Position>({ row: 0, col: 3 });
  const [selection, setSelection] = useState<Range>({ from: active, to: active });
  const [edit, setEdit] = useState<EditSession | null>(null);
  const [message, setMessage] = useState('');
  const [candidate, setCandidate] = useState(0);
  const [suggestionsClosed, setSuggestionsClosed] = useState(false);
  const [history, setHistory] = useState<SpreadsheetDocument[]>([]);
  const [future, setFuture] = useState<SpreadsheetDocument[]>([]);
  const [caret, setCaret] = useState(0);
  const [pasteValues, setPasteValues] = useState(false);
  const composing = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const [focusRequest, setFocusRequest] = useState<{ target: 'input' | 'grid'; caret?: number } | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const dragging = useRef<{
    reference: boolean;
    from: Position;
    insertion?: { start: number; end: number };
    draft?: string;
  } | null>(null);
  const buffer = useRef<CopyBuffer | null>(null);
  const expected = useRef(document);
  const id = useId();
  const contents = useMemo(() => contentMap(document), [document]);
  const results = useMemo(() => evaluateDocument(document), [document]);
  const refs = useMemo(() => (edit?.draft.startsWith('=') ? references(edit.draft) : []), [edit?.draft]);
  const functionMatch = edit?.draft.slice(0, caret).match(/(?:^=|[=(,+\-*/])([A-Z]*)$/i);
  const suggestions =
    edit &&
    !readOnly &&
    !suggestionsClosed &&
    !edit.referenceMode &&
    functionMatch &&
    (functionMatch[1] || edit.draft.slice(0, caret) === '=')
      ? FUNCTIONS.filter(fn => fn.name.startsWith(functionMatch[1].toUpperCase()))
      : [];
  const signature = edit?.draft
    .slice(0, caret)
    .match(/\b(SUM|AVERAGE|IF)\([^()]*$/i)?.[1]
    .toUpperCase();
  const conflict = Boolean(edit && edit.base !== document);

  useEffect(() => {
    if (document !== expected.current) {
      buffer.current = null;
      setHistory([]);
      setFuture([]);
      expected.current = document;
    }
  }, [document]);

  function focusInput(position?: number) {
    setFocusRequest({ target: 'input', caret: position });
  }
  function focusGrid() {
    setFocusRequest({ target: 'grid' });
  }
  // Apply focus after the draft/selection DOM is committed, before another key
  // can be delivered. A deferred RAF can route a fast Undo into the old input.
  useLayoutEffect(() => {
    if (!focusRequest) return;
    const target = focusRequest.target === 'input' ? input.current : root.current;
    target?.focus({ preventScroll: true });
    if (focusRequest.target === 'input' && focusRequest.caret !== undefined)
      input.current?.setSelectionRange(focusRequest.caret, focusRequest.caret);
  }, [focusRequest]);
  function select(position: Position, extend = false) {
    const clamped = {
      row: Math.max(0, Math.min(ROWS - 1, position.row)),
      col: Math.max(0, Math.min(COLS - 1, position.col)),
    };
    setActive(clamped);
    setSelection(current => ({ from: extend ? current.from : clamped, to: clamped }));
    root.current
      ?.querySelector(`[data-sheet-cell="${address(clamped)}"]`)
      ?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }
  function begin(text?: string, position = active) {
    if (readOnly) return;
    const draft = text ?? editValue(contents.get(cellKey(position)));
    setEdit({ origin: position, draft, base: document, referenceMode: false });
    setCaret(draft.length);
    setCandidate(0);
    setSuggestionsClosed(false);
    setMessage('');
    focusInput(draft.length);
  }
  function publish(next: SpreadsheetDocument) {
    expected.current = next;
    setHistory(current => [...current.slice(-19), document]);
    setFuture([]);
    onChange(next);
  }
  function commit(move?: Position): boolean {
    if (!edit) return true;
    if (readOnly) return false;
    if (conflict) {
      setMessage(
        t(
          '문서가 교체되었습니다. 초안을 복사하거나 Esc로 취소한 뒤 다시 편집하세요.',
          'The document was replaced. Copy your draft or cancel with Esc before editing again.',
        ),
      );
      return false;
    }
    const syntax = edit.draft.startsWith('=')
      ? validateFormula(edit.draft)
      : edit.draft.length > 2048
      ? t('최대 2,048자까지 입력할 수 있습니다.', 'Maximum 2,048 characters.')
      : null;
    if (syntax) {
      setSuggestionsClosed(true);
      setMessage(syntax);
      focusInput();
      return false;
    }
    const next = inputContent(edit.draft);
    if (JSON.stringify(next) !== JSON.stringify(contents.get(cellKey(edit.origin))))
      publish(updateCells(document, [{ position: edit.origin, content: next }]));
    setEdit(null);
    setMessage('');
    if (move) select(move);
    else select(edit.origin);
    focusGrid();
    return true;
  }
  function undo(redo = false) {
    if (readOnly || edit) return;
    const stack = redo ? future : history;
    const snapshot = stack[stack.length - 1];
    if (!snapshot) return;
    const next = { ...snapshot, revision: document.revision + 1 };
    expected.current = next;
    if (redo) {
      setFuture(stack.slice(0, -1));
      setHistory(current => [...current, document]);
    } else {
      setHistory(stack.slice(0, -1));
      setFuture(current => [...current, document]);
    }
    onChange(next);
    setMessage('');
    focusGrid();
  }
  function chooseFunction(index: number) {
    if (!edit || !functionMatch || !suggestions.length) return;
    const name = suggestions[index % suggestions.length].name;
    const start = caret - functionMatch[1].length;
    const text = `${name}(`;
    setEdit({ ...edit, draft: edit.draft.slice(0, start) + text + edit.draft.slice(caret) });
    setSuggestionsClosed(true);
    setCaret(start + text.length);
    focusInput(start + text.length);
  }
  function startReference(position: Position, insertion: { start: number; end: number }, draft = edit!.draft) {
    if (!edit || conflict) return;
    const reference = { from: position, to: position };
    const value = rangeAddress(reference);
    setEdit({
      ...edit,
      draft: draft.slice(0, insertion.start) + value + draft.slice(insertion.end),
      referenceMode: true,
      reference,
      insertion: { start: insertion.start, end: insertion.start + value.length },
    });
    setSuggestionsClosed(true);
    setCaret(insertion.start + value.length);
  }
  function extendReference(position: Position, extend: boolean) {
    if (!edit?.reference || !edit.insertion) return;
    const reference = { from: extend ? edit.reference.from : position, to: position };
    const value = rangeAddress(reference);
    setEdit({
      ...edit,
      reference,
      draft: edit.draft.slice(0, edit.insertion.start) + value + edit.draft.slice(edit.insertion.end),
      insertion: { start: edit.insertion.start, end: edit.insertion.start + value.length },
    });
    setCaret(edit.insertion.start + value.length);
    root.current
      ?.querySelector(`[data-sheet-cell="${address(position)}"]`)
      ?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }
  function onEditorKey(event: KeyboardEvent<HTMLInputElement>) {
    if (!edit || event.nativeEvent.isComposing || composing.current || event.keyCode === 229) return;
    const key = event.key;
    if (readOnly && key !== 'Escape') return;
    if (suggestions.length && ['ArrowDown', 'ArrowUp', 'Tab', 'Enter'].includes(key)) {
      event.preventDefault();
      if (key === 'Tab' || key === 'Enter') chooseFunction(candidate);
      else setCandidate((candidate + (key === 'ArrowDown' ? 1 : suggestions.length - 1)) % suggestions.length);
      return;
    }
    if (key === 'Escape') {
      event.preventDefault();
      if (suggestions.length) setSuggestionsClosed(true);
      else if (edit.referenceMode) {
        setEdit({ ...edit, referenceMode: false, reference: undefined, insertion: undefined });
        focusInput(caret);
      } else {
        setEdit(null);
        setMessage('');
        focusGrid();
      }
    } else if (key === 'F2') {
      event.preventDefault();
      if (edit.referenceMode) {
        setEdit({ ...edit, referenceMode: false });
        focusInput(caret);
      } else {
        const span = referenceInsertion(
          edit.draft,
          input.current?.selectionStart ?? caret,
          input.current?.selectionEnd ?? caret,
        );
        if (span) startReference(edit.origin, span);
      }
    } else if (edit.referenceMode && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(key)) {
      event.preventDefault();
      const pos = edit.reference?.to ?? edit.origin;
      extendReference(
        {
          row: Math.max(0, Math.min(ROWS - 1, pos.row + (key === 'ArrowDown' ? 1 : key === 'ArrowUp' ? -1 : 0))),
          col: Math.max(0, Math.min(COLS - 1, pos.col + (key === 'ArrowRight' ? 1 : key === 'ArrowLeft' ? -1 : 0))),
        },
        event.shiftKey,
      );
    } else if (key === 'Enter' || key === 'Tab') {
      event.preventDefault();
      if (edit.referenceMode) {
        setEdit({ ...edit, referenceMode: false, reference: undefined, insertion: undefined });
        focusInput(caret);
      } else
        commit({
          row: edit.origin.row + (key === 'Enter' ? (event.shiftKey ? -1 : 1) : 0),
          col: edit.origin.col + (key === 'Tab' ? (event.shiftKey ? -1 : 1) : 0),
        });
    }
  }
  function onGridKey(event: KeyboardEvent<HTMLDivElement>) {
    if (event.target !== root.current || composing.current || event.nativeEvent.isComposing || event.keyCode === 229)
      return;
    const key = event.key;
    if ((event.ctrlKey || event.metaKey) && key.toLowerCase() === 'z') {
      event.preventDefault();
      undo(event.shiftKey);
    } else if ((event.ctrlKey || event.metaKey) && key.toLowerCase() === 'y') {
      event.preventDefault();
      undo(true);
    } else if (key === 'F2' || key === 'Enter') {
      event.preventDefault();
      begin();
    } else if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(key)) {
      event.preventDefault();
      select(
        {
          row: active.row + (key === 'ArrowDown' ? 1 : key === 'ArrowUp' ? -1 : 0),
          col:
            active.col +
            (key === 'ArrowRight' ? 1 : key === 'ArrowLeft' ? -1 : key === 'Tab' ? (event.shiftKey ? -1 : 1) : 0),
        },
        event.shiftKey && key !== 'Tab',
      );
    } else if ((key === 'Delete' || key === 'Backspace') && !readOnly) {
      event.preventDefault();
      const changes = [];
      for (let row = 0; row < ROWS; row++)
        for (let col = 0; col < COLS; col++)
          if (inRange({ row, col }, selection)) changes.push({ position: { row, col } });
      publish(updateCells(document, changes));
    } else if (key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey && !readOnly) {
      event.preventDefault();
      begin(key);
    } else if (key === 'Escape') {
      setSelection({ from: active, to: active });
    }
  }
  function cellPointer(event: PointerEvent<HTMLTableCellElement>, position: Position) {
    if (event.button !== 0) return;
    event.preventDefault();
    if (edit && readOnly) {
      focusInput();
      return;
    }
    if (edit && !conflict) {
      const insertion = referenceInsertion(
        edit.draft,
        input.current?.selectionStart ?? caret,
        input.current?.selectionEnd ?? caret,
      );
      if (insertion) {
        dragging.current = { reference: true, from: position, insertion, draft: edit.draft };
        startReference(position, insertion);
        focusInput();
        return;
      }
      if (!commit(position)) return;
    } else if (edit) {
      setMessage(t('초안을 취소한 뒤 새 문서를 편집하세요.', 'Cancel your draft before editing the new document.'));
      return;
    }
    select(position, event.shiftKey);
    dragging.current = { reference: false, from: event.shiftKey ? selection.from : position };
    focusGrid();
  }
  function onCopy(event: ClipboardEvent<HTMLDivElement>) {
    if (edit || event.target !== root.current) return;
    event.preventDefault();
    const copy = copyRange(document.id, selection, contents, results);
    buffer.current = copy;
    event.clipboardData.setData('text/plain', copy.text);
    event.clipboardData.setData(
      'text/html',
      `<span data-bgrid-copy="${copy.token}">${copy.text
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')}</span>`,
    );
    setMessage(
      t(
        '복사했습니다. 같은 시트에 붙이면 수식의 상대 참조가 이동합니다.',
        'Copied. Pasting in this sheet shifts relative formula references.',
      ),
    );
  }
  function onPaste(event: ClipboardEvent<HTMLDivElement>) {
    if (edit || readOnly || event.target !== root.current) return;
    event.preventDefault();
    try {
      const changes = pasteRange(
        event.clipboardData.getData('text/plain'),
        event.clipboardData.getData('text/html'),
        buffer.current,
        document.id,
        active,
        valuesOnly.current || pasteValues,
      );
      publish(updateCells(document, changes));
      setMessage(t('붙여넣었습니다.', 'Pasted.'));
    } catch (cause) {
      setMessage(String(cause));
    }
    valuesOnly.current = false;
  }
  const valuesOnly = useRef(false);
  const value = edit?.draft ?? rawValue(contents.get(cellKey(active)));
  return (
    <div className='bgrid-sheet' data-sheet-prototype='true'>
      <div className='bgrid-sheet-tools'>
        <strong>
          BGridSheet <span>{t('실험', 'Experimental')}</span>
        </strong>
        <div>
          <button type='button' onClick={() => undo()} disabled={readOnly || !!edit || !history.length}>
            {t('실행 취소', 'Undo')}
          </button>
          <button
            type='button'
            aria-pressed={pasteValues}
            disabled={readOnly || !!edit}
            title={t(
              '켜고 Ctrl/Cmd+V를 누르면 계산된 값만 붙여넣습니다.',
              'Enable, then use Ctrl/Cmd+V to paste calculated values only.',
            )}
            onClick={() => {
              setPasteValues(value => !value);
              focusGrid();
            }}
          >
            {t('값만 붙여넣기', 'Paste values only')}
          </button>
          <button type='button' onClick={() => undo(true)} disabled={readOnly || !!edit || !future.length}>
            {t('다시 실행', 'Redo')}
          </button>
        </div>
      </div>
      <div className='bgrid-sheet-formula'>
        <output aria-label={t('활성 셀', 'Active cell')}>{address(edit?.origin ?? active)}</output>
        <span aria-hidden='true'>ƒx</span>
        <div className='bgrid-sheet-input-wrap'>
          <input
            ref={input}
            aria-label={t('수식 입력', 'Formula input')}
            value={value}
            readOnly={readOnly}
            placeholder={t('값 또는 =SUM(A1:B3)', 'Value or =SUM(A1:B3)')}
            role='combobox'
            aria-autocomplete='list'
            aria-expanded={suggestions.length > 0}
            aria-controls={`${id}-functions`}
            aria-activedescendant={suggestions.length ? `${id}-function-${candidate % suggestions.length}` : undefined}
            onFocus={() => {
              if (!edit && !readOnly) begin();
            }}
            onCompositionStart={() => {
              composing.current = true;
            }}
            onCompositionEnd={() => {
              composing.current = false;
            }}
            onSelect={event => setCaret(event.currentTarget.selectionStart ?? 0)}
            onChange={event => {
              const draft = event.target.value;
              if (edit) setEdit({ ...edit, draft, referenceMode: false, reference: undefined, insertion: undefined });
              setCaret(event.target.selectionStart ?? draft.length);
              setCandidate(0);
              setSuggestionsClosed(false);
              setMessage('');
            }}
            onKeyDown={onEditorKey}
          />
          {suggestions.length > 0 && (
            <div
              className='bgrid-sheet-suggestions'
              role='listbox'
              id={`${id}-functions`}
              aria-label={t('수식 목록', 'Functions')}
            >
              {suggestions.map((fn, i) => (
                <button
                  type='button'
                  key={fn.name}
                  role='option'
                  aria-selected={i === candidate % suggestions.length}
                  id={`${id}-function-${i}`}
                  onPointerDown={event => event.preventDefault()}
                  onClick={() => chooseFunction(i)}
                >
                  <b>{fn.name}</b>
                  <span>{locale === 'en' ? fn.en : fn.ko}</span>
                </button>
              ))}
              <small>{t('↑↓ 선택 · Tab/Enter 삽입 · Esc 닫기', '↑↓ choose · Tab/Enter insert · Esc close')}</small>
            </div>
          )}
        </div>
        {edit && (
          <>
            <button
              type='button'
              aria-label={t('편집 저장', 'Commit edit')}
              disabled={readOnly}
              onClick={() => commit()}
            >
              ✓
            </button>
            <button
              type='button'
              aria-label={t('편집 취소', 'Cancel edit')}
              onClick={() => {
                setEdit(null);
                setMessage('');
                focusGrid();
              }}
            >
              ×
            </button>
          </>
        )}
      </div>
      <div className='bgrid-sheet-hint' aria-live='polite'>
        {readOnly
          ? t('읽기 전용 · 초안은 취소 전까지 보관됩니다.', 'Read only · Any draft stays available until cancelled.')
          : conflict
          ? t(
              '문서가 교체되어 초안을 보존 중입니다. 복사 또는 취소하세요.',
              'Document replaced. Your draft is preserved; copy or cancel it.',
            )
          : edit?.referenceMode
          ? t(
              '참조 선택 중 · 방향키 / Shift+방향키 · Enter로 입력 복귀',
              'Picking reference · Arrows / Shift+Arrows · Enter returns to input',
            )
          : signature
          ? FUNCTIONS.find(fn => fn.name === signature)?.signature
          : t(
              '셀 선택 후 입력 · F2 편집 · = 수식 목록 · 범위를 클릭하거나 드래그',
              'Select a cell and type · F2 edit · = functions · Click or drag a reference',
            )}
      </div>
      {refs.length > 0 && (
        <div className='bgrid-sheet-ref-legend' aria-label={t('수식 참조', 'Formula references')}>
          {refs.map((ref, index) => (
            <span key={`${ref.start}-${ref.text}`} className={`bgrid-sheet-ref-${index % 4}`}>
              {ref.text}
            </span>
          ))}
        </div>
      )}
      <div
        ref={root}
        className='bgrid-sheet-viewport'
        tabIndex={0}
        role='grid'
        aria-label={t('실험용 스프레드시트', 'Experimental spreadsheet')}
        aria-rowcount={ROWS + 1}
        aria-colcount={COLS + 1}
        aria-readonly={readOnly}
        aria-activedescendant={`${id}-${address(active)}`}
        onKeyDown={onGridKey}
        onKeyDownCapture={event => {
          if (event.target === root.current && !edit && !readOnly && (event.key === 'Process' || event.keyCode === 229))
            input.current?.focus();
          if (event.target === root.current && (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'v')
            valuesOnly.current = event.shiftKey;
        }}
        onCopy={onCopy}
        onPaste={onPaste}
        onPointerUp={() => {
          dragging.current = null;
          if (edit?.referenceMode) focusInput(caret);
        }}
        onPointerLeave={event => {
          if (!event.buttons) dragging.current = null;
        }}
      >
        <table role='presentation'>
          <thead>
            <tr role='row'>
              <th role='columnheader' aria-label={t('행 번호', 'Row numbers')}></th>
              {Array.from({ length: COLS }, (_, col) => (
                <th role='columnheader' key={col}>
                  {columnName(col)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: ROWS }, (_, row) => (
              <tr role='row' key={row}>
                <th role='rowheader'>{row + 1}</th>
                {Array.from({ length: COLS }, (_, col) => {
                  const pos = { row, col },
                    key = cellKey(pos),
                    content = contents.get(key),
                    result = results.get(key);
                  const refIndex = refs.findIndex(ref => inRange(pos, ref.range));
                  const isOrigin = edit && samePosition(pos, edit.origin);
                  const error = result && typeof result === 'object';
                  return (
                    <td
                      role='gridcell'
                      key={col}
                      id={`${id}-${address(pos)}`}
                      data-sheet-cell={address(pos)}
                      aria-label={`${address(pos)}: ${displayValue(result)}`}
                      aria-selected={inRange(pos, selection)}
                      title={content?.kind === 'formula' ? content.expression : undefined}
                      className={[
                        inRange(pos, selection) ? 'bgrid-sheet-selected' : '',
                        samePosition(active, pos) ? 'bgrid-sheet-active' : '',
                        isOrigin ? 'bgrid-sheet-origin' : '',
                        refIndex >= 0 ? `bgrid-sheet-ref-${refIndex % 4}` : '',
                        error ? 'bgrid-sheet-error' : '',
                        content?.kind === 'formula' ? 'bgrid-sheet-calculated' : '',
                      ].join(' ')}
                      onPointerDown={event => cellPointer(event, pos)}
                      onPointerEnter={event => {
                        const drag = dragging.current;
                        if (!drag || !event.buttons) return;
                        if (drag.reference && edit && drag.insertion && drag.draft !== undefined) {
                          const reference = { from: drag.from, to: pos },
                            text = rangeAddress(reference);
                          setEdit({
                            ...edit,
                            draft:
                              drag.draft.slice(0, drag.insertion.start) + text + drag.draft.slice(drag.insertion.end),
                            referenceMode: true,
                            reference,
                            insertion: { start: drag.insertion.start, end: drag.insertion.start + text.length },
                          });
                          setCaret(drag.insertion.start + text.length);
                        } else {
                          setActive(pos);
                          setSelection({ from: drag.from, to: pos });
                        }
                      }}
                      onDoubleClick={() => {
                        if (!edit) begin(undefined, pos);
                      }}
                    >
                      {isOrigin ? (
                        <span className='bgrid-sheet-cell-draft'>{edit.draft || ' '}</span>
                      ) : (
                        displayValue(result)
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className='bgrid-sheet-status'>
        <span>
          {rangeAddress(selection)} · {ROWS} × {COLS} · rev {document.revision}
        </span>
        <span>{edit ? `${t('편집 중', 'Editing')} ${address(edit.origin)}` : t('준비', 'Ready')}</span>
      </div>
      <p className='bgrid-sheet-message' role='status'>
        {message || '\u00a0'}
      </p>
    </div>
  );
}
