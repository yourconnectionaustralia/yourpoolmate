import { Icon } from './icons.jsx';

// Getting started, for a new member. What counts as done: src/lib/startList.js.
export function StartList({ steps, onOpen, onShowAround, onHide }) {
  const done = steps.filter((s) => s.done).length;
  const next = steps.find((s) => !s.done && s.view);
  return (
    <section className="start-list" aria-labelledby="start-title">
      <div className="start-head">
        <h2 id="start-title">Getting started</h2>
        <p>{done} of {steps.length} done</p>
      </div>
      <ol>
        {steps.map((s, i) => {
          const body = (
            <>
              <span className="start-mark" aria-hidden="true">{s.done ? Icon.check : i + 1}</span>
              <span className="start-text">
                <span className="start-name">{s.title}{s.done && <span className="sr-only">, done</span>}</span>
                {(!s.done || s.id === 'pool') && <span className="start-note">{s.note}</span>}
              </span>
              {!s.done && s.view && <span className="icon-row-go" aria-hidden="true">{Icon.chevron}</span>}
            </>
          );
          const cls = `start-row${s.done ? ' is-done' : ''}${s === next ? ' is-next' : ''}`;
          return (
            <li key={s.id}>
              {!s.done && s.view
                ? <button type="button" className={cls} onClick={() => onOpen(s.view)}>{body}</button>
                : <div className={cls}>{body}</div>}
            </li>
          );
        })}
      </ol>
      <div className="start-foot">
        <button type="button" className="mate-text" onClick={onShowAround}>Show me around</button>
        <button type="button" className="mate-text" onClick={onHide}>Hide this list</button>
      </div>
    </section>
  );
}
