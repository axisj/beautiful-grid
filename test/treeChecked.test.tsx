import { createRef, useState, type Key } from 'react';
import type { BGridDataItem, BGridRef } from '../beautiful-grid/types';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { BGrid } from '../beautiful-grid/BGrid';

const columns = [{ id: 'name', key: 'name', label: 'Name', width: 180 }];
type Item = { id: string; name: string; parentId: string | null };
const makeData = (): BGridDataItem<Item>[] =>
  ['P', 'A', 'B'].map(id => ({ values: { id, name: id, parentId: id === 'P' ? null : 'P' } }));
const boxes = () => screen.getAllByRole('checkbox');
const states = () => boxes().map(box => box.getAttribute('aria-checked'));
const click = (index: number) => fireEvent.click(boxes()[index]);
const fold = () => fireEvent.click(screen.getByRole('button', { name: /^(Expand|Collapse) row$/ }));

describe('independent tree checkboxes', () => {
  it('does not check newly expanded rows when all visible rows were checked', () => {
    const onChange = vi.fn();
    render(
      <BGrid
        width={400}
        height={240}
        columns={columns}
        data={makeData()}
        rowKey='id'
        tree={{ parentRowKey: 'parentId' }}
        rowChecked={{ onChange }}
      />,
    );
    click(1);
    expect(states()).toEqual(['true', 'true']);
    fold();
    expect(states()).toEqual(['mixed', 'true', 'false', 'false']);
    expect(onChange).toHaveBeenCalledExactlyOnceWith([0], ['P'], true);
  });

  it('counts visible rows again on collapse and retains hidden keys', () => {
    const onChange = vi.fn();
    render(
      <BGrid
        width={400}
        height={240}
        columns={columns}
        data={makeData()}
        rowKey='id'
        tree={{ parentRowKey: 'parentId', defaultExpandedRowKeys: ['P'] }}
        rowChecked={{ checkedRowKeys: ['A'], onChange }}
      />,
    );
    fold();
    expect(states()).toEqual(['false', 'false']);
    fold();
    expect(states()).toEqual(['mixed', 'false', 'true', 'false']);
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('cascading tree checkboxes', () => {
  const tree = { parentRowKey: 'parentId', defaultExpandedRowKeys: ['P'] };
  const base = { width: 400, height: 280, columns, rowKey: 'id', tree };

  it('keeps controlled keys, partial states and exported rows consistent across folds and keyboard toggles', () => {
    const data = makeData();
    const ref = createRef<BGridRef<typeof data[number]['values']>>();
    const onChange = vi.fn();
    function Controlled() {
      const [keys, setKeys] = useState<Key[]>([]);
      return (
        <BGrid
          {...base}
          data={data}
          ref={ref}
          rowChecked={{
            cascade: true,
            checkedRowKeys: keys,
            onChange: (indexes, next, all) => {
              onChange(indexes, next, all);
              setKeys(next);
            },
          }}
        />
      );
    }
    render(<Controlled />);
    const exported = () => ref.current!.getExportData({ rows: 'checked' }).rows.map(row => row.rowKey);
    click(2);
    expect(states()).toEqual(['mixed', 'mixed', 'true', 'false']);
    expect(boxes()[1]).toHaveClass('bgrid-row-selector--indeterminate');
    expect(exported()).toEqual(['A']);
    fold();
    expect(states()).toEqual(['mixed', 'mixed']);
    expect(exported()).toEqual(['A']);
    expect(onChange).toHaveBeenCalledExactlyOnceWith([1], ['A'], 'indeterminate');
    fireEvent.keyDown(boxes()[1], { key: ' ' });
    expect(states()).toEqual(['true', 'true']);
    expect(exported()).toEqual(['P', 'A', 'B']);
    expect(data.map(item => item.checked)).toEqual([true, true, true]);
    fold();
    expect(states()).toEqual(['true', 'true', 'true', 'true']);
    click(2);
    expect(onChange).toHaveBeenLastCalledWith([2], ['B'], 'indeterminate');
    expect(states()).toEqual(['mixed', 'mixed', 'false', 'true']);
    click(2);
    expect(states()).toEqual(['true', 'true', 'true', 'true']);
    click(1);
    expect(onChange).toHaveBeenLastCalledWith([], [], false);
    expect(states()).toEqual(['false', 'false', 'false', 'false']);
    expect(onChange).toHaveBeenCalledTimes(5);
    expect(data.map(item => item.checked)).toEqual([false, false, false]);
  });

  it('normalizes external parent keys, child keys and source indexes silently', () => {
    const data = makeData();
    const onChange = vi.fn();
    const view = (checkedRowKeys?: Key[], checkedIndexes?: number[]) => (
      <BGrid {...base} data={data} rowChecked={{ cascade: true, checkedRowKeys, checkedIndexes, onChange }} />
    );
    const { rerender } = render(view(['P']));
    expect(states()).toEqual(['true', 'true', 'true', 'true']);
    rerender(view(['A']));
    expect(states()).toEqual(['mixed', 'mixed', 'true', 'false']);
    rerender(view(['A', 'B']));
    expect(states()).toEqual(['true', 'true', 'true', 'true']);
    rerender(view(['P', 'A']));
    expect(states()).toEqual(['true', 'true', 'true', 'true']);
    rerender(view(undefined, [2]));
    expect(states()).toEqual(['mixed', 'mixed', 'false', 'true']);
    rerender(view([], [0]));
    expect(states()).toEqual(['false', 'false', 'false', 'false']);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('propagates through multiple levels, including collapsed children and unsorted source indexes', () => {
    const data = [
      { values: { id: 'C', name: 'C', parentId: 'A' } },
      ...makeData(),
      { values: { id: 'D', name: 'D', parentId: 'A' } },
    ];
    const onChange = vi.fn();
    render(<BGrid {...base} data={data} rowChecked={{ cascade: true, onChange }} />);
    click(2);
    expect(states()).toEqual(['mixed', 'mixed', 'true', 'false']);
    expect(onChange).toHaveBeenLastCalledWith([2, 0, 4], ['A', 'C', 'D'], 'indeterminate');
    fireEvent.click(screen.getByRole('button', { name: 'Expand row' }));
    click(3);
    expect(states()).toEqual(['mixed', 'mixed', 'mixed', 'false', 'true', 'false']);
    click(4);
    expect(states()).toEqual(Array(6).fill('false'));
    click(1);
    expect(states()).toEqual(Array(6).fill('true'));
    click(2);
    expect(onChange).toHaveBeenLastCalledWith([3], ['B'], 'indeterminate');
  });

  it('preserves disabled keys, skips disabled parents, and lets enabled grandchildren participate', () => {
    const data = [...makeData(), { values: { id: 'C', name: 'C', parentId: 'A' } }];
    const onChange = vi.fn();
    render(
      <BGrid
        {...base}
        data={data}
        tree={{ ...tree, defaultExpandedRowKeys: ['P', 'A'] }}
        rowChecked={{ cascade: true, disabled: i => i === 1, checkedRowKeys: ['A'], onChange }}
      />,
    );
    expect(states()).toEqual(['false', 'false', 'true', 'false', 'false']);
    click(2);
    expect(onChange).not.toHaveBeenCalled();
    click(1);
    expect(states()).toEqual(Array(5).fill('true'));
    click(0);
    expect(onChange).toHaveBeenLastCalledWith([1], ['A'], false);
    click(3);
    expect(states()).toEqual(['mixed', 'mixed', 'true', 'true', 'false']);
  });

  it('treats a parent with only disabled children as independently selectable', () => {
    const onChange = vi.fn();
    render(<BGrid {...base} data={makeData()} rowChecked={{ cascade: true, disabled: i => i > 0, onChange }} />);
    click(0);
    expect(states()).toEqual(['true', 'true', 'false', 'false']);
    expect(onChange).toHaveBeenCalledExactlyOnceWith([0], ['P'], true);
  });

  it('scopes header actions to filter matches, preserves other keys and toggles full branches directly', () => {
    const data = makeData();
    const onChange = vi.fn();
    const view = (filter?: string) => (
      <BGrid
        {...base}
        data={data}
        columns={[{ ...columns[0], filter: { type: 'text' } }]}
        rowChecked={{ cascade: true, onChange }}
        dataControl={{
          mode: 'client',
          query: {
            sortParams: [{ columnId: 'name', key: 'name', orderBy: 'desc' }],
            filterParams: filter
              ? [{ type: 'text', columnId: 'name', key: 'name', operator: 'contains', value: filter }]
              : [],
          },
          onChange: vi.fn(),
        }}
      />
    );
    const { rerender } = render(view('A'));
    click(0);
    expect(states()).toEqual(['true', 'mixed', 'true']);
    expect(onChange).toHaveBeenCalledExactlyOnceWith([1], ['A'], true);
    rerender(view());
    expect(states()).toEqual(['mixed', 'mixed', 'false', 'true']);
    click(2);
    expect(states()).toEqual(['true', 'true', 'true', 'true']);
    rerender(view('A'));
    click(0);
    expect(onChange).toHaveBeenLastCalledWith([2], ['B'], false);
    expect(states()).toEqual(['false', 'mixed', 'false']);
    click(1);
    expect(states()).toEqual(['true', 'true', 'true']);
    click(1);
    expect(onChange).toHaveBeenLastCalledWith([], [], false);
    expect(onChange).toHaveBeenCalledTimes(5);
  });

  it('retains uncontrolled keys when folding and reordering a new input array', () => {
    const onChange = vi.fn();
    const view = (data: BGridDataItem<Item>[], expandedRowKeys: Key[]) => (
      <BGrid
        {...base}
        data={data}
        tree={{ parentRowKey: 'parentId', expandedRowKeys }}
        rowChecked={{ cascade: true, onChange }}
      />
    );
    const { rerender } = render(view(makeData(), ['P']));
    click(2);
    rerender(view(makeData(), []));
    expect(states()).toEqual(['mixed', 'mixed']);
    rerender(view(makeData().reverse(), ['P']));
    expect(states()).toEqual(['mixed', 'mixed', 'false', 'true']);
    expect(onChange).toHaveBeenCalledTimes(1);
    click(2);
    expect(states()).toEqual(['true', 'true', 'true', 'true']);
  });

  it('disables the header when no selectable rows remain', () => {
    const onChange = vi.fn();
    render(<BGrid {...base} data={makeData()} rowChecked={{ cascade: true, disabled: () => true, onChange }} />);
    expect(boxes()[0]).toHaveAttribute('aria-disabled', 'true');
    click(0);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('keeps radio selection independent', () => {
    const onChange = vi.fn();
    render(<BGrid {...base} data={makeData()} rowChecked={{ cascade: true, isRadio: true, onChange }} />);
    fireEvent.click(screen.getAllByRole('radio')[0]);
    expect(onChange).toHaveBeenCalledExactlyOnceWith([0], ['P'], 'indeterminate');
  });
});
