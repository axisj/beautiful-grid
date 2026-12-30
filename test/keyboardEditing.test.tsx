import * as React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { BGrid } from '../beautiful-grid';
import { createDateEditorPlugin, createSelectEditorPlugin } from '../beautiful-grid/editors';
import type { BGridColumn, BGridDataItem, BGridProps } from '../beautiful-grid/types';

interface Row {
  first: string;
  second: string;
}
const columns: BGridColumn<Row>[] = [
  { key: 'first', label: 'First', width: 120, editable: true, editor: { type: 'text' } },
  { key: 'second', label: 'Second', width: 120, editable: true, editor: { type: 'text' } },
];
const data: BGridDataItem<Row>[] = [
  { values: { first: 'A1', second: 'B1' } },
  { values: { first: 'A2', second: 'B2' } },
];

function setup(props: Partial<BGridProps<Row>> = {}) {
  const onChangeData = vi.fn();
  const { container } = render(
    <BGrid
      width={350}
      height={220}
      columns={columns}
      data={data}
      editable
      cellNavigationOptions={{ defaultActiveCell: { rowIndex: 0, columnIndex: 0 } }}
      onChangeData={onChangeData}
      {...props}
    />,
  );
  const grid = container.querySelector<HTMLElement>('[role="grid"]')!;
  const gateway = container.querySelector<HTMLInputElement>('[data-bgrid-text-editor-gateway="true"]')!;
  act(() => grid.focus());
  const active = (row: number, column: number) =>
    expect(
      container.querySelector(`td[data-bgrid-cell="true"][data-row-index="${row}"][data-column-index="${column}"]`),
    ).toHaveClass('bgrid-cell-active');
  const key = (key: string, shiftKey = false) => fireEvent.keyDown(document.activeElement!, { key, shiftKey });
  return { container, gateway, key, active, onChangeData };
}

describe('keyboard-only built-in editing', () => {
  it('edits every cell with F2 and Tab, reverses across rows, and cancels without losing focus', async () => {
    const { gateway, key, active, onChangeData } = setup();
    for (const [index, value] of ['one', 'two', 'three', 'four'].entries()) {
      active(Math.floor(index / 2), index % 2);
      key('F2');
      await waitFor(() => expect(gateway).toHaveClass('bgrid-text-editor-active'));
      expect(gateway.value).toBe(data[Math.floor(index / 2)].values[index % 2 ? 'second' : 'first']);
      fireEvent.input(gateway, { target: { value } });
      key('Tab');
      await waitFor(() => expect(gateway).not.toHaveClass('bgrid-text-editor-active'));
      await waitFor(() => expect(gateway).toHaveFocus());
    }
    active(1, 1); // wrap defaults to false at the end of the grid.
    expect(onChangeData.mock.calls.map(call => [call[0], call[1], call[2][call[1] ? 'second' : 'first']])).toEqual([
      [0, 0, 'one'],
      [0, 1, 'two'],
      [1, 0, 'three'],
      [1, 1, 'four'],
    ]);
    key('Tab', true);
    active(1, 0);
    key('Enter');
    await waitFor(() => expect(gateway).toHaveClass('bgrid-text-editor-active'));
    fireEvent.input(gateway, { target: { value: 'reverse' } });
    key('Tab', true);
    await waitFor(() => expect(gateway).not.toHaveClass('bgrid-text-editor-active'));
    active(0, 1);
    await waitFor(() => expect(gateway).toHaveFocus());
    key('Enter');
    await waitFor(() => expect(gateway).toHaveClass('bgrid-text-editor-active'));
    expect(gateway.value).toBe('two');
    fireEvent.input(gateway, { target: { value: 'discard' } });
    key('Escape');
    await waitFor(() => expect(gateway).not.toHaveClass('bgrid-text-editor-active'));
    await waitFor(() => expect(gateway).toHaveFocus());
    expect(onChangeData).toHaveBeenCalledTimes(5);
    key('ArrowDown');
    active(1, 1);
    key('ArrowLeft');
    active(1, 0);
    key('ArrowUp');
    active(0, 0);
  });

  it('keeps caret arrow keys inside the editor and saves Enter without moving cells', async () => {
    const { gateway, key, active, onChangeData } = setup();
    key('Enter');
    await waitFor(() => expect(gateway).toHaveClass('bgrid-text-editor-active'));
    fireEvent.input(gateway, { target: { value: 'edited' } });
    for (const arrow of ['ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp']) key(arrow);
    active(0, 0);
    expect(onChangeData).not.toHaveBeenCalled();
    key('Enter');
    await waitFor(() => expect(gateway).not.toHaveClass('bgrid-text-editor-active'));
    active(0, 0);
    await waitFor(() => expect(gateway).toHaveFocus());
    key('ArrowDown');
    active(1, 0);
  });

  it.each(['text', 'date'] as const)(
    'scrolls the destination into view after a %s edit crosses the visible row boundary',
    async editorType => {
      const { container, gateway, key, active } = setup({
        columns: [
          columns[0],
          {
            ...columns[1],
            editor: editorType === 'date' ? createDateEditorPlugin<Row>({ id: 'date' }) : { type: 'text' },
          },
        ],
        data: Array.from({ length: 30 }, (_, index) => ({ values: { first: `A${index}`, second: '2026-08-21' } })),
        cellNavigationOptions: { defaultActiveCell: { rowIndex: 0, columnIndex: 1 } },
      });
      const scroll = container.querySelector<HTMLElement>('[role="rfdg-scroll-container"]')!;
      Object.defineProperties(scroll, {
        clientHeight: { configurable: true, value: 29 },
        scrollHeight: { configurable: true, value: 870 },
      });
      key('F2');
      if (editorType === 'text') {
        await waitFor(() => expect(gateway).toHaveClass('bgrid-text-editor-active'));
        fireEvent.input(gateway, { target: { value: 'saved' } });
      } else {
        expect(container.querySelector('input[type="date"]')).toHaveFocus();
      }
      key('Tab');
      await waitFor(() => expect(gateway).not.toHaveClass('bgrid-text-editor-active'));
      active(1, 0);
      await waitFor(() => expect(scroll.scrollTop).toBeGreaterThan(0));
    },
  );

  it('does not leave an invalid cell when Tab validation fails', async () => {
    const { gateway, key, active, onChangeData } = setup({
      columns: [
        {
          ...columns[0],
          editor: {
            type: 'text',
            parseValue: value => {
              if (value === 'bad') throw new Error('invalid');
              return value;
            },
          },
        },
        columns[1],
      ],
    });
    key('F2');
    await waitFor(() => expect(gateway).toHaveClass('bgrid-text-editor-active'));
    fireEvent.input(gateway, { target: { value: 'bad' } });
    key('Tab');
    await waitFor(() => expect(gateway).toHaveAttribute('aria-invalid', 'true'));
    active(0, 0);
    expect(gateway).toHaveFocus();
    expect(onChangeData).not.toHaveBeenCalled();
    fireEvent.input(gateway, { target: { value: 'good' } });
    key('Tab');
    await waitFor(() => expect(gateway).not.toHaveClass('bgrid-text-editor-active'));
    active(0, 1);
  });

  it('does not commit or navigate on Enter/Tab during Korean IME composition', async () => {
    const { gateway, key, active, onChangeData } = setup();
    fireEvent.compositionStart(gateway);
    fireEvent.input(gateway, { target: { value: '한글' }, inputType: 'insertCompositionText' });
    key('Enter');
    key('Tab');
    expect(onChangeData).not.toHaveBeenCalled();
    active(0, 0);
    fireEvent.compositionEnd(gateway, { data: '한글' });
    key('Tab');
    await waitFor(() => expect(onChangeData).toHaveBeenCalledTimes(1));
    active(0, 1);
    expect(onChangeData.mock.calls[0][2].first).toBe('한글');
  });

  it('can navigate through read-only cells without opening their editor', async () => {
    const { gateway, key, active, onChangeData } = setup({ columns: [columns[0], { ...columns[1], editable: false }] });
    key('F2');
    await waitFor(() => expect(gateway).toHaveClass('bgrid-text-editor-active'));
    fireEvent.input(gateway, { target: { value: 'saved' } });
    key('Tab');
    await waitFor(() => expect(gateway).not.toHaveClass('bgrid-text-editor-active'));
    await waitFor(() => expect(gateway).toHaveFocus());
    active(0, 1);
    key('F2');
    expect(gateway).not.toHaveClass('bgrid-text-editor-active');
    key('Tab');
    active(1, 0);
    expect(onChangeData).toHaveBeenCalledTimes(1);
  });

  it.each([false, true])('respects grid wrap=%s after saving at the last cell', async wrap => {
    const { gateway, key, active } = setup({
      cellNavigationOptions: { wrap, defaultActiveCell: { rowIndex: 1, columnIndex: 1 } },
    });
    key('F2');
    await waitFor(() => expect(gateway).toHaveClass('bgrid-text-editor-active'));
    key('Tab');
    await waitFor(() => expect(gateway).not.toHaveClass('bgrid-text-editor-active'));
    active(wrap ? 0 : 1, wrap ? 0 : 1);
  });

  it('lets a date be edited through multiple keyboard changes before Tab saves and moves', async () => {
    const { container, key, active, onChangeData, gateway } = setup({
      columns: [{ ...columns[0], editor: createDateEditorPlugin<Row>({ id: 'date' }) }, columns[1]],
      data: [{ values: { first: '2026-08-21', second: 'B1' } }],
    });
    key('F2');
    const input = container.querySelector<HTMLInputElement>('input[type="date"]')!;
    expect(input).toHaveFocus();
    fireEvent.keyDown(input, { key: 'ArrowUp' });
    fireEvent.change(input, { target: { value: '2027-08-21' } });
    expect(input).toBeInTheDocument();
    expect(onChangeData).not.toHaveBeenCalled();
    fireEvent.keyDown(input, { key: 'ArrowRight' });
    fireEvent.keyDown(input, { key: 'ArrowUp' });
    fireEvent.change(input, { target: { value: '2027-09-21' } });
    key('Tab');
    await waitFor(() => expect(onChangeData).toHaveBeenCalledTimes(1));
    expect(onChangeData.mock.calls[0][2].first).toBe('2027-09-21');
    active(0, 1);
    await waitFor(() => expect(gateway).toHaveFocus());
  });

  it.each(['Tab', 'Enter'])('keeps an incomplete date open on %s and permits a deliberate clear', async saveKey => {
    const { container, key, active, onChangeData } = setup({
      columns: [{ ...columns[0], editor: createDateEditorPlugin<Row>({ id: 'date' }) }, columns[1]],
      data: [{ values: { first: '2026-08-21', second: 'B1' } }],
    });
    key('F2');
    const input = container.querySelector<HTMLInputElement>('input[type="date"]')!;
    key('Backspace');
    // Browsers expose both partial dates and fully empty dates as an empty value.
    input.setCustomValidity('Incomplete date');
    fireEvent.change(input, { target: { value: '' } });
    key(saveKey);
    expect(onChangeData).not.toHaveBeenCalled();
    expect(input).toHaveFocus();
    active(0, 0);
    input.setCustomValidity('');
    key(saveKey);
    await waitFor(() => expect(onChangeData).toHaveBeenCalledTimes(1));
    expect(onChangeData.mock.calls[0][2].first).toBe('');
    active(0, saveKey === 'Tab' ? 1 : 0);
  });

  it('cancels a keyboard date draft with Escape', async () => {
    const { container, key, onChangeData, gateway } = setup({
      columns: [{ ...columns[0], editor: createDateEditorPlugin<Row>({ id: 'date' }) }, columns[1]],
      data: [{ values: { first: '2026-08-21', second: 'B1' } }],
    });
    key('Enter');
    const input = container.querySelector<HTMLInputElement>('input[type="date"]')!;
    fireEvent.keyDown(input, { key: '2' });
    fireEvent.change(input, { target: { value: '2028-08-21' } });
    key('Escape');
    expect(container.querySelector('input[type="date"]')).not.toBeInTheDocument();
    expect(onChangeData).not.toHaveBeenCalled();
    await waitFor(() => expect(gateway).toHaveFocus());
  });

  it('still saves a pointer-selected date immediately after keyboard interaction', async () => {
    const { container, key, onChangeData } = setup({
      columns: [{ ...columns[0], editor: createDateEditorPlugin<Row>({ id: 'date' }) }, columns[1]],
      data: [{ values: { first: '2026-08-21', second: 'B1' } }],
    });
    key('F2');
    const input = container.querySelector<HTMLInputElement>('input[type="date"]')!;
    fireEvent.keyDown(input, { key: 'ArrowRight' });
    fireEvent.pointerDown(input);
    fireEvent.change(input, { target: { value: '2026-09-22' } });
    await waitFor(() => expect(onChangeData).toHaveBeenCalledTimes(1));
    expect(onChangeData.mock.calls[0][2].first).toBe('2026-09-22');
    expect(input).not.toBeInTheDocument();
  });

  it('saves a select value with Shift+Tab, restores focus, and crosses the previous row boundary', async () => {
    const { container, key, active, gateway } = setup({
      columns: [
        {
          ...columns[0],
          editor: createSelectEditorPlugin<Row>({
            id: 'select',
            openOnMount: false,
            options: [
              { value: 'A1', label: 'A1' },
              { value: 'A2', label: 'A2' },
            ],
          }),
        },
        columns[1],
      ],
      cellNavigationOptions: { defaultActiveCell: { rowIndex: 1, columnIndex: 0 } },
    });
    key('F2');
    const select = container.querySelector('select')!;
    expect(select).toHaveFocus();
    key('Tab', true);
    await waitFor(() => expect(container.querySelector('select')).not.toBeInTheDocument());
    active(0, 1);
    await waitFor(() => expect(gateway).toHaveFocus());
    key('F2');
    await waitFor(() => expect(gateway).toHaveClass('bgrid-text-editor-active'));
  });
});
