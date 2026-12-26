/**
 * The bar where the work waits for the person: yes, or what should be different, in their own words. The
 * same place and the same height at every stage.
 */
import { useState, type ReactNode } from 'react';

export function YesBar({ label, hint, yes, onYes, onChange, onAnew, busy, more }: { label: string; hint: string; yes: string; onYes: () => void; onChange: (note: string) => void; onAnew?: (note: string) => void; busy: boolean; more?: ReactNode }) {
  const [note, setNote] = useState('');
  const said = note.trim();
  const change = () => {
    if (busy || !said) return;
    onChange(said);
    setNote('');
  };
  return (
    <form
      className="dw-bar yes"
      onSubmit={(e) => {
        e.preventDefault();
        if (busy) return;
        // (Return in the field sends what is written there; it is never the yes)
        change();
      }}
    >
      <label className="dw-bar-l" htmlFor="dw-change">
        {label}
      </label>
      <input id="dw-change" className="txt" maxLength={300} disabled={busy} value={note} onChange={(e) => setNote(e.target.value)} placeholder={hint} />
      <div className="dw-bar-a">
        {said ? (
          <>
            {onAnew && (
              <button type="button" className="btn lg ghost" disabled={busy} onClick={() => (onAnew(said), setNote(''))}>
                Draw it anew
              </button>
            )}
            <button type="submit" className="btn lg primary" disabled={busy}>
              Change it
            </button>
          </>
        ) : (
          <>
            {more}
            <button type="button" className="btn lg primary" disabled={busy} onClick={onYes}>
              {yes}
            </button>
          </>
        )}
      </div>
    </form>
  );
}
