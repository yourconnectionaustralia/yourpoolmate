// The main thing to do on a screen: a big yellow button with an icon, what it
// does, and one line on what is behind it.
export function BigButton({ icon, title, note, onClick }) {
  return (
    <button type="button" className="big-btn" onClick={onClick}>
      <span className="big-btn-icon" aria-hidden="true">{icon}</span>
      <span className="big-btn-text"><span className="big-btn-title">{title}</span>{note && <span className="big-btn-note">{note}</span>}</span>
    </button>
  );
}
