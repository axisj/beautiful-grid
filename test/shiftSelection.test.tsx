import * as React from 'react';
import { fireEvent, render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BGrid } from '../beautiful-grid';
import type { BGridProps } from '../beautiful-grid/types';

const columns = [
  { key: 'id', label: 'ID', width: 100 },
  { key: 'group', label: 'Group', width: 100 },
  { key: 'name', label: 'Name', width: 100 },
];
const data = Array.from({ length: 8 }, (_, index) => ({
  values: { id: index, group: Math.floor(index / 2), name: `Row ${index}` },
}));

function setup(props: Partial<BGridProps<any>> = {}) {
  const { container } = render(<BGrid width={500} height={400} columns={columns} data={data} {...props} />);
  const cell = (row: number, column: number) =>
    container.querySelector<HTMLElement>(
      `td[data-bgrid-cell="true"][data-row-index="${row}"][data-column-index="${column}"]`,
    )!;
  const select = (row: number, column: number, shiftKey = false) => {
    fireEvent.pointerDown(cell(row, column), { button: 0, shiftKey });
    // A small real pointer movement occurs even during a Shift-click.
    fireEvent.pointerOver(cell(row, column));
    fireEvent.pointerUp(cell(row, column));
  };
  const geometry = () =>
    Array.from(container.querySelectorAll<HTMLElement>('[data-bgrid-selection-fragment="true"]')).map(element => ({
      top: element.style.top,
      height: element.style.height,
    }));
  return { container, cell, select, geometry };
}

describe('Shift-click selection anchor', () => {
  it.each(['first', 'last'] as const)(
    'keeps an upward Shift-click anchored with %s focus mode',
    multiSelectFocusMode => {
      const { select, geometry } = setup({ cellSelectionOptions: { multiSelectFocusMode } });
      select(4, 0);
      select(1, 2, true);
      expect(geometry()).toEqual([{ top: '29px', height: '116px' }]);
      select(3, 2, true);
      expect(geometry()).toEqual([{ top: '87px', height: '58px' }]);
      select(6, 2, true);
      expect(geometry()).toEqual([{ top: '116px', height: '87px' }]);
      select(4, 0, true);
      expect(geometry()).toEqual([{ top: '116px', height: '29px' }]);
    },
  );

  it('retains the anchor when a Shift-click becomes a drag across it', () => {
    const { cell, select, geometry } = setup();
    select(4, 0);
    fireEvent.pointerDown(cell(1, 2), { button: 0, shiftKey: true });
    fireEvent.pointerOver(cell(6, 2));
    expect(geometry()).toEqual([{ top: '116px', height: '87px' }]);
    fireEvent.pointerOver(cell(2, 2));
    fireEvent.pointerUp(cell(2, 2));
    expect(geometry()).toEqual([{ top: '58px', height: '87px' }]);
  });

  it('keeps the same range across frozen row and column boundaries', () => {
    const { select, geometry } = setup({ frozenColumnIndex: 1, frozenRowCount: 2 });
    select(4, 2);
    select(0, 0, true);
    expect(geometry()).toEqual([
      { top: '0px', height: '58px' },
      { top: '0px', height: '58px' },
      { top: '0px', height: '87px' },
      { top: '0px', height: '87px' },
    ]);
  });

  it('retains the entire merged anchor when extending upward and then downward', () => {
    const { select, geometry } = setup({ cellMergeOptions: { columnsMap: { 1: { mergeBy: 'group' } } } });
    select(4, 1); // Logical anchor occupies rows 4 and 5.
    select(1, 2, true);
    expect(geometry()).toEqual([{ top: '29px', height: '145px' }]);
    select(7, 2, true);
    expect(geometry()).toEqual([{ top: '116px', height: '116px' }]);
  });

  it('keeps both rows of a merged anchor when shrinking to its first row in another column', () => {
    const { select, geometry } = setup({ cellMergeOptions: { columnsMap: { 1: { mergeBy: 'group' } } } });
    select(4, 1);
    select(1, 2, true);
    select(4, 2, true);
    expect(geometry()).toEqual([{ top: '116px', height: '58px' }]);
  });

  it('extends the latest additive range without changing earlier ranges', () => {
    const { cell, select, geometry } = setup();
    select(0, 0);
    fireEvent.pointerDown(cell(4, 1), { button: 0, ctrlKey: true });
    fireEvent.pointerUp(cell(4, 1));
    select(2, 2, true);
    expect(geometry()).toEqual([
      { top: '0px', height: '29px' },
      { top: '58px', height: '87px' },
    ]);
  });
});
