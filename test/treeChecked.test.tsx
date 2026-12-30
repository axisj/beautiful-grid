import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { BGrid } from '../beautiful-grid/BGrid';

const columns = [{ id: 'name', key: 'name', label: 'Name', width: 180 }];
const makeData = () => ['P', 'A', 'B'].map(id => ({ values: { id, name: id, parentId: id === 'P' ? null : 'P' } }));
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
