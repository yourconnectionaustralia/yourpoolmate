// ─────────────────────────────────────────────────────────────────
// CHEMICALS TABS
// ─────────────────────────────────────────────────────────────────
// My Shed, the shopping list and Costs are one place ("Chemicals") with
// three tabs, so More lists one item instead of three. Each tab is still its
// own screen, so shortcuts and the bottom bar can point straight at one.
const TABS = [
  { view: 'shed', label: 'My Shed' },
  { view: 'shop', label: 'Shopping list' },
  { view: 'costs', label: 'Costs' },
];

export const CHEM_VIEWS = TABS.map((t) => t.view);

export function ChemTabs({ activeView, onNav, shopCount = 0 }) {
  return (
    <div className="chem-band"><nav className="chem-tabs" aria-label="Chemicals">
      {TABS.map((t) => (
        <button
          key={t.view}
          type="button"
          className={`chem-tab${activeView === t.view ? ' is-on' : ''}`}
          aria-current={activeView === t.view ? 'page' : undefined}
          onClick={() => onNav(t.view)}
        >
          {t.label}
          {t.view === 'shop' && shopCount > 0 && <span className="chem-tab-badge">{shopCount}</span>}
        </button>
      ))}
    </nav></div>
  );
}
