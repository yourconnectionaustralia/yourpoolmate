import { useEffect, useRef } from 'react';
import { SEASONAL_TIPS_LABEL } from '../data/season.js';
import { Icon, NAV_ICONS } from '../icons.jsx';
import { MemberTag } from '../MemberLock.jsx';

// ─────────────────────────────────────────────────────────────────
// MOBILE MORE DRAWER (slide-up sheet)
// ─────────────────────────────────────────────────────────────────
// A frosted sheet of picture tiles (Dec 2026): scan the pictures, tap one. The
// frosting stays pale enough that every word keeps its contrast over any page.
// No pin stars: the bar and Today's shortcuts are chosen in Profile → Layout.
export function MobileMoreDrawer({ activeView, onNav, onClose, onHelp, onFeedback, feedbackNoteCount = 0, shopCount = 0, pendingActions = 0, nav = [], onSignOut, locked = false }) {
  const sheetRef = useRef(null);
  const grabRef = useRef(null);

  // Swipe down to close. The grab bar always drags; the rest of the sheet drags
  // only when it is scrolled to the top, so scrolling the list still works.
  // Native listeners (not React's) so a downward drag can stop the page from
  // scrolling or pull-to-refreshing underneath.
  useEffect(() => {
    const sheet = sheetRef.current;
    const grab = grabRef.current;
    if (!sheet || !grab) return undefined;
    let startY = 0;
    let startT = 0;
    let dy = 0;
    let armed = false;
    let dragging = false;
    const setY = (y, animate) => {
      sheet.style.transition = animate ? 'transform 0.2s ease-out' : 'none';
      sheet.style.transform = y ? `translateY(${y}px)` : '';
    };
    const onStart = (e) => {
      if (e.touches.length !== 1) return;
      startY = e.touches[0].clientY;
      startT = Date.now();
      dy = 0;
      dragging = false;
      armed = grab.contains(e.target) || sheet.scrollTop <= 0;
    };
    const onMove = (e) => {
      if (!armed) return;
      dy = e.touches[0].clientY - startY;
      if (dy <= 0) {
        if (dragging) setY(0, false);
        return;
      }
      if (!dragging && dy < 6) return;
      dragging = true;
      if (e.cancelable) e.preventDefault();
      setY(dy, false);
    };
    const onEnd = () => {
      if (!dragging) return;
      dragging = false;
      armed = false;
      const speed = dy / Math.max(1, Date.now() - startT);
      if (dy > 70 || speed > 0.5) {
        setY(sheet.offsetHeight, true);
        window.setTimeout(onClose, 160);
      } else {
        setY(0, true);
      }
    };
    sheet.addEventListener('touchstart', onStart, { passive: true });
    sheet.addEventListener('touchmove', onMove, { passive: false });
    sheet.addEventListener('touchend', onEnd);
    sheet.addEventListener('touchcancel', onEnd);
    return () => {
      sheet.removeEventListener('touchstart', onStart);
      sheet.removeEventListener('touchmove', onMove);
      sheet.removeEventListener('touchend', onEnd);
      sheet.removeEventListener('touchcancel', onEnd);
    };
  }, [onClose]);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // One grid of pictures. Water tests is not here: the Test button in the bar
  // already opens it. Screens already on the bottom bar are left out.
  const items = [
    { view: 'health',    label: 'Today' },
    { view: 'plan',      label: 'Plan', badge: pendingActions },
    { view: 'history',   label: 'History' },
    { view: 'chat',      label: 'Ask Mate', members: locked },
    { view: 'fixer',     label: 'Problem fixer' },
    // One place with three tabs: My Shed, Shopping list, Costs.
    { view: shopCount > 0 ? 'shop' : 'shed', icon: NAV_ICONS.shed, label: 'Chemicals', badge: shopCount, also: ['shed', 'shop', 'costs'] },
    { view: 'setup',     label: 'Pool setup' },
    { view: 'equipment', label: 'Equipment' },
    { view: 'schedule',  label: SEASONAL_TIPS_LABEL },
    { view: 'profile',   label: 'Profile' },
  ].filter((it) => !(it.also ?? [it.view]).every((v) => nav.includes(v)));
  const tile = (item) => {
    const on = (item.also ?? [item.view]).includes(activeView);
    return (
      <button
        key={item.view}
        type="button"
        className={`mobile-drawer-tile${on ? ' active' : ''}`}
        aria-current={on ? 'page' : undefined}
        onClick={() => { onNav(item.view); onClose(); }}
        data-tour={`drawer-${item.view}`}
      >
        <span className="mobile-drawer-icon" aria-hidden="true">{item.icon ?? NAV_ICONS[item.view]}</span>
        <span>{item.label}</span>
        {item.members && <MemberTag />}
        {item.badge > 0 && <span className="mobile-drawer-badge" aria-label={`${item.badge} waiting`}>{item.badge}</span>}
      </button>
    );
  };

  return (
    <>
      <div className="mobile-drawer-backdrop" onClick={onClose} />
      <div className="mobile-drawer" ref={sheetRef} role="dialog" aria-label="More">
        <button type="button" className="mobile-drawer-grab" ref={grabRef} onClick={onClose} aria-label="Close menu">
          <span className="mobile-drawer-handle" />
        </button>
        <div className="mobile-drawer-grid">{items.map(tile)}</div>
        <div className="mobile-drawer-foot">
        <button
          className="mobile-drawer-item"
          onClick={() => { onClose(); onHelp?.(); }}
        >
          <span className="mobile-drawer-icon">{Icon.help}</span>
          <span>Help</span>
        </button>
        <button
          type="button"
          className="mobile-drawer-item"
          onClick={() => { onClose(); onFeedback?.(); }}
        >
          <span className="mobile-drawer-icon">{Icon.feedback}</span>
          <span>Feedback</span>
          {feedbackNoteCount > 0 && (
            <span className="mobile-drawer-badge">{feedbackNoteCount}</span>
          )}
        </button>
        {onSignOut && (
          <button
            type="button"
            className="mobile-drawer-item"
            onClick={() => { onClose(); onSignOut(); }}
          >
            <span className="mobile-drawer-icon">{Icon.signOut}</span>
            <span>Sign out</span>
          </button>
        )}
        </div>
      </div>
    </>
  );
}
