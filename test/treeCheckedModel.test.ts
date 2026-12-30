import { describe, expect, it } from 'vitest';
import { buildTreeStructure } from '../beautiful-grid/utils/treeData';
import {
  buildTreeCheckModel,
  normalizeTreeChecks,
  toggleTreeCheck,
  toggleTreeHeader,
  treeCheckedAll,
} from '../beautiful-grid/utils/treeChecked';

describe('tree checkbox aggregation', () => {
  it('checks and clears a 10,000-level tree without recursion', () => {
    const data = Array.from({ length: 10000 }, (_, id) => ({ values: { id, parent: id - 1 } }));
    const model = buildTreeCheckModel(buildTreeStructure(data, 'id', 'parent'), data);
    const initial = normalizeTreeChecks(model, new Map());
    const checked = toggleTreeCheck(initial, 9999, true);
    expect(checked.checkedIndexesMap.size).toBe(10000);
    expect(treeCheckedAll(checked)).toBe(true);
    expect(toggleTreeCheck(checked, 0, false).checkedIndexesMap.size).toBe(0);
    expect(initial.checkedIndexesMap.size).toBe(0);
  });

  it('keeps incremental counts equal to a fresh leaf-based calculation across branches', () => {
    const data = Array.from({ length: 200 }, (_, id) => ({ values: { id, parent: Math.floor((id - 1) / 3) } }));
    const model = buildTreeCheckModel(
      buildTreeStructure(data, 'id', 'parent'),
      data,
      i => i % 7 === 0,
      data.map((_, i) => i).filter(i => i % 3 === 0),
    );
    let state = normalizeTreeChecks(model, new Map([[7, true]]));
    for (let step = 0; step < 100; step++) {
      const i = (step * 43) % data.length;
      state =
        step % 11 === 0
          ? toggleTreeHeader(state, step % 2 === 0)
          : toggleTreeCheck(state, i, !state.checkedIndexesMap.has(i));
      const leaves = new Map(state.checkedIndexesMap);
      for (const node of model.nodes) if (node.end > node.start + 1) leaves.delete(node.index);
      const rebuilt = normalizeTreeChecks(model, leaves);
      expect(state.partial).toEqual(rebuilt.partial);
      expect(state.headerCount).toBe(rebuilt.headerCount);
      expect(state.checkedIndexesMap).toEqual(rebuilt.checkedIndexesMap);
      expect(state.checkedIndexesMap.has(7)).toBe(true);
    }
  });
});
