import { useCallback, useState } from 'react';

// Minimise a Home section with the "−" at its top right (Dec 2026). The choice
// is remembered on this device only, so a section the owner tucked away stays
// tucked away next time. The swim call is never minimised: it is the answer.

const KEY = 'ypm_collapsed_sections';
// These start minimised, because their heading already gives the answer (pump
// hours) or they can wait (last 30 days). Opening one is remembered too.
const START_TUCKED = ['pump-hours', 'thirty-days'];
const OPENED = 'open:';

function readSet() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY));
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

export function useCollapsed(id) {
  const [collapsed, setCollapsed] = useState(() => {
    const set = readSet();
    return set.includes(id) || (START_TUCKED.includes(id) && !set.includes(OPENED + id));
  });
  const toggle = useCallback(() => {
    setCollapsed((was) => {
      const next = !was;
      try {
        const list = readSet().filter((x) => x !== id && x !== OPENED + id);
        list.push(next ? id : OPENED + id);
        localStorage.setItem(KEY, JSON.stringify(list));
      } catch { /* private mode: still works for this visit */ }
      return next;
    });
  }, [id]);
  return [collapsed, toggle];
}

// The round "−" / "+" button. 44px tap area, the glyph itself is small.
export function CollapseButton({ collapsed, onToggle, name, controls }) {
  return (
    <button
      type="button"
      className="collapse-btn"
      onClick={onToggle}
      aria-expanded={!collapsed}
      aria-controls={controls}
      aria-label={`${collapsed ? 'Show' : 'Minimise'} ${name}`}
      title={collapsed ? 'Show' : 'Minimise'}
    >
      <span aria-hidden="true">{collapsed ? '+' : '−'}</span>
    </button>
  );
}
