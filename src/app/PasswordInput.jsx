import { useState } from 'react';
import { Icon } from './icons.jsx';

// A password box with an eye button to show or hide what was typed (Dec 2026).
// Older owners mistype on phone keyboards; seeing it saves a failed sign-in.
// Showing is per field, never remembered.
export function PasswordInput({ id, value, onChange, autoComplete = 'current-password', required = false, name }) {
  const [shown, setShown] = useState(false);
  return (
    <div className="password-field">
      <input
        id={id}
        name={name}
        className="input"
        type={shown ? 'text' : 'password'}
        autoComplete={autoComplete}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        required={required}
        value={value}
        onChange={onChange}
      />
      <button
        type="button"
        className="password-eye"
        onClick={() => setShown((s) => !s)}
        aria-label={shown ? 'Hide password' : 'Show password'}
        aria-pressed={shown}
        aria-controls={id}
      >
        {shown ? Icon.eyeOff : Icon.eye}
      </button>
    </div>
  );
}
