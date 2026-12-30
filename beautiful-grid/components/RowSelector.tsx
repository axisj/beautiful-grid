import * as React from 'react';
import { useAppStore } from '../store';

interface Props {
  checked?: boolean;
  isRadio?: boolean;
  indeterminate?: boolean;
  disabled?: boolean;
  ariaLabel?: string;
  busy?: boolean;
  handleChange?: (checked: boolean) => void;
}

function RowSelector({ checked = false, isRadio, indeterminate, handleChange, disabled, ariaLabel, busy }: Props) {
  const itemHeight = useAppStore(s => s.itemHeight);
  const checkboxHeight = isRadio ? 15 : Math.min(15, itemHeight);

  const stateClassName = [
    'bgrid-row-selector',
    isRadio ? 'bgrid-row-selector--radio' : '',
    checked && !isRadio ? 'bgrid-row-selector--checked' : '',
    checked && isRadio ? 'bgrid-row-selector--checked bgrid-row-selector--checked-radio' : '',
    indeterminate ? 'bgrid-row-selector--indeterminate' : '',
    disabled ? 'bgrid-row-selector--disabled' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <span
      className={'bgrid-row-selector-container'}
      onPointerDown={event => event.stopPropagation()}
      onClick={event => {
        event.preventDefault();
        event.stopPropagation();
        if (disabled) return;
        handleChange?.(!checked);
      }}
    >
      <div
        role={isRadio ? 'radio' : 'checkbox'}
        aria-checked={indeterminate ? 'mixed' : checked}
        aria-disabled={disabled}
        aria-label={ariaLabel}
        aria-busy={busy || undefined}
        tabIndex={disabled ? -1 : 0}
        onKeyDown={event => {
          if (disabled || (event.key !== ' ' && event.key !== 'Enter')) return;
          event.preventDefault();
          event.stopPropagation();
          handleChange?.(!checked);
        }}
        className={stateClassName}
        style={{ width: checkboxHeight, height: checkboxHeight }}
      >
        {!isRadio && (checked || indeterminate) && (
          <svg className='bgrid-row-selector-mark' viewBox='0 0 13 13' aria-hidden='true'>
            {indeterminate ? (
              <rect x='3' y='3' width='7' height='7' />
            ) : (
              <path
                d='M2.5 6.5 5.5 9.5 10.5 3.5'
                fill='none'
                stroke='#fff'
                strokeWidth='2'
                strokeLinecap='round'
                strokeLinejoin='round'
              />
            )}
          </svg>
        )}
      </div>
    </span>
  );
}

export default RowSelector;
