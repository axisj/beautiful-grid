import type { BGridDataItem, BGridRowChecked, CheckedAll } from '../types';
import type { TreeStructure } from './treeData';

interface CheckNode {
  index: number;
  parent?: CheckNode;
  start: number;
  end: number;
  leaves: number;
  headerTarget: boolean;
}

/** A selectable subtree occupies [start, end) in preorder, even when folded. */
export function buildTreeCheckModel<T>(
  structure: TreeStructure,
  data: BGridDataItem<T>[],
  disabled?: BGridRowChecked<T>['disabled'],
  matches?: readonly number[],
) {
  const nodes: CheckNode[] = [];
  const byIndex = new Map<number, CheckNode>();
  const stack: { index: number; parent?: CheckNode }[] = structure.roots
    .slice()
    .reverse()
    .map(index => ({ index }));
  while (stack.length) {
    const entry = stack.pop()!;
    const { index } = entry;
    let parent = entry.parent;
    // A disabled row retains its own value. Its eligible children still participate.
    if (!disabled?.(index, data[index])) {
      parent = { index, parent, start: nodes.length, end: nodes.length + 1, leaves: 0, headerTarget: false };
      nodes.push(parent);
      byIndex.set(index, parent);
    }
    const children = structure.childrenByParentIndex.get(index);
    if (!children) continue;
    for (let i = children.length - 1; i >= 0; i--) stack.push({ index: children[i], parent });
  }

  const matched = matches && new Set(matches);
  let headerSize = 0;
  for (let i = nodes.length - 1; i >= 0; i--) {
    const node = nodes[i];
    if (!node.leaves) {
      node.leaves = 1;
      node.headerTarget = !matched || matched.has(node.index);
      if (node.headerTarget) headerSize++;
    }
    if (node.parent) {
      node.parent.leaves += node.leaves;
      node.parent.end = Math.max(node.parent.end, node.end);
    }
  }
  return { structure, nodes, byIndex, headerSize };
}

type CheckModel = ReturnType<typeof buildTreeCheckModel>;

export interface TreeChecks {
  model: CheckModel;
  /** Number of selected leaves for partially checked branches only. */
  partial: Map<number, number>;
  headerCount: number;
  checkedIndexesMap: Map<number, boolean>;
}

export function treeCheckedAll({ model, headerCount }: TreeChecks): CheckedAll {
  return headerCount === 0 ? false : headerCount === model.headerSize ? true : 'indeterminate';
}

/** Explicit parent keys select their entire branch. Derive parents again from the leaves. */
export function normalizeTreeChecks(model: CheckModel, input: ReadonlyMap<number, unknown>): TreeChecks {
  const checkedIndexesMap = new Map<number, boolean>();
  const partial = new Map<number, number>();
  let headerCount = 0;
  // Walk only requested subtrees. A controlled echo can include both a parent and its children.
  for (const index of input.keys()) {
    if (!Number.isInteger(index) || index < 0 || index >= model.structure.keys.length) continue;
    const node = model.byIndex.get(index);
    if (!node) {
      checkedIndexesMap.set(index, true); // Explicitly selected disabled row.
      continue;
    }
    for (let i = node.start; i < node.end; ) {
      const child = model.nodes[i];
      if (checkedIndexesMap.has(child.index)) {
        i = child.end;
        continue;
      }
      checkedIndexesMap.set(child.index, true);
      if (child.headerTarget) headerCount++;
      i++;
    }
  }

  // Count each selected subtree once, then aggregate its ancestors in reverse preorder.
  const ancestors = new Set<CheckNode>();
  const addCount = (node: CheckNode, count: number) => partial.set(node.index, (partial.get(node.index) ?? 0) + count);
  for (const index of checkedIndexesMap.keys()) {
    const node = model.byIndex.get(index);
    if (!node?.parent || checkedIndexesMap.has(node.parent.index)) continue;
    addCount(node.parent, node.leaves);
    for (let p: CheckNode | undefined = node.parent; p && !ancestors.has(p); p = p.parent) ancestors.add(p);
  }
  for (const node of [...ancestors].sort((a, b) => b.start - a.start)) {
    const count = partial.get(node.index)!;
    if (count === node.leaves) {
      checkedIndexesMap.set(node.index, true);
      partial.delete(node.index);
    }
    if (node.parent) addCount(node.parent, count);
  }
  return { model, checkedIndexesMap, partial, headerCount };
}

/** A derived parent is not an instruction to select newly inserted descendants. */
export function rebindTreeChecks(previous: TreeChecks, model: CheckModel): TreeChecks {
  const input = new Map<number, boolean>();
  for (const index of previous.checkedIndexesMap.keys()) {
    const nextIndex = model.structure.indexByKey.get(previous.model.structure.keys[index]);
    if (nextIndex === undefined) continue;
    const old = previous.model.byIndex.get(index);
    const next = model.byIndex.get(nextIndex);
    if (next && (next.end > next.start + 1 || (old && old.end > old.start + 1))) continue;
    input.set(nextIndex, true);
  }
  return normalizeTreeChecks(model, input);
}

export function toggleTreeCheck(state: TreeChecks, index: number, checked: boolean): TreeChecks {
  const { model } = state;
  const node = model.byIndex.get(index);
  if (!node) return state;
  const checkedIndexesMap = new Map(state.checkedIndexesMap);
  const partial = new Map(state.partial);
  let headerCount = state.headerCount;
  const previous = (n: CheckNode) =>
    state.checkedIndexesMap.has(n.index) ? n.leaves : state.partial.get(n.index) ?? 0;
  const delta = (checked ? node.leaves : 0) - previous(node);
  for (let i = node.start; i < node.end; i++) {
    const child = model.nodes[i];
    if (child.headerTarget && checked !== checkedIndexesMap.has(child.index)) headerCount += checked ? 1 : -1;
    if (checked) checkedIndexesMap.set(child.index, true);
    else checkedIndexesMap.delete(child.index);
    partial.delete(child.index);
  }
  // Incremental counts avoid rescanning siblings for a single leaf change.
  for (let parent = node.parent; parent; parent = parent.parent) {
    const count = previous(parent) + delta;
    if (count === parent.leaves) checkedIndexesMap.set(parent.index, true);
    else checkedIndexesMap.delete(parent.index);
    if (count > 0 && count < parent.leaves) partial.set(parent.index, count);
    else partial.delete(parent.index);
  }
  return { model, checkedIndexesMap, partial, headerCount };
}

export function toggleTreeHeader(state: TreeChecks, checked: boolean): TreeChecks {
  const input = new Map(state.checkedIndexesMap);
  for (const node of state.model.nodes) {
    // Remove derived parents before normalization so a previous full selection cannot reselect a cleared leaf.
    if (node.end > node.start + 1) input.delete(node.index);
    else if (node.headerTarget) {
      if (checked) input.set(node.index, true);
      else input.delete(node.index);
    }
  }
  return normalizeTreeChecks(state.model, input);
}
