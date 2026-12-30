import { useEffect, useRef, type Key } from 'react';
import { useAppStore, useAppStoreApi } from '../store';
import type { BGridRowChecked } from '../types';
import { rebindTreeChecks, treeCheckedAll, type TreeChecks } from './treeChecked';

function sameMembers(a: Set<Key>, b: Set<Key>) {
  if (a.size !== b.size) return false;
  for (const value of a) if (!b.has(value)) return false;
  return true;
}

function selectedKeys(checks: TreeChecks) {
  return Array.from(checks.checkedIndexesMap.keys(), index => checks.model.structure.keys[index]);
}

interface ControlledSelection {
  byKey: boolean;
  requested: Set<Key>;
  selected: Set<Key>;
  checks: TreeChecks;
}

export function useTreeCheckSync<T>(incoming: TreeChecks | undefined, rowChecked?: BGridRowChecked<T>) {
  const store = useAppStoreApi<T>();
  const previous = useRef<ControlledSelection | undefined>(undefined);
  const input = rowChecked?.checkedRowKeys ?? rowChecked?.checkedIndexes;
  const byKey = !!rowChecked?.checkedRowKeys;
  // A controlled parent may reject a click. Restore the committed selection in that case.
  const live = useAppStore(s => (incoming && input ? s.treeChecks : undefined));
  const onChange = rowChecked?.onChange;
  useEffect(() => {
    if (!incoming) {
      previous.current = undefined;
      return;
    }
    const { treeChecks: current, setCheckedIndexesMap } = store.getState();
    const last = previous.current;
    let next = incoming;
    let notify = false;
    if (input) {
      const requested = new Set<Key>(input);
      const unchanged = last && last.byKey === byKey && sameMembers(requested, last.requested);
      if (unchanged) {
        const before = last.checks.model.structure;
        const after = incoming.model.structure;
        if (last.checks.model === incoming.model) {
          if (current === last.checks) return;
          next = last.checks;
        } else if (
          byKey
            ? input.every(key => before.indexByKey.has(key) || !after.indexByKey.has(key))
            : input.every(i => before.keys[Number(i)] === after.keys[Number(i)])
        ) {
          // Reuse leaf choices only while the requested keys still refer to the same rows.
          next = rebindTreeChecks(last.checks, incoming.model);
        }
      }
      const selected = new Set<Key>(byKey ? selectedKeys(next) : next.checkedIndexesMap.keys());
      notify = !sameMembers(requested, selected) && !(unchanged && sameMembers(last.selected, selected));
      previous.current = { byKey, requested, selected, checks: next };
    } else {
      previous.current = undefined;
      if (current) {
        if (current.model === incoming.model) return;
        next = rebindTreeChecks(current, incoming.model);
        notify = !sameMembers(new Set(selectedKeys(current)), new Set(selectedKeys(next)));
      }
    }
    setCheckedIndexesMap(next.checkedIndexesMap, next);
    if (notify) onChange?.([...next.checkedIndexesMap.keys()], selectedKeys(next), treeCheckedAll(next));
  }, [store, incoming, input, byKey, live, onChange]);
}
