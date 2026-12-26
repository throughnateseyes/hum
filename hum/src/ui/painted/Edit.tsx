/**
 * Text that can be changed where it stands: it reads as text until it is clicked. Kept on leaving the
 * field; Escape puts back what was there.
 */
import { useLayoutEffect, useRef, useState } from 'react';

export function Edit({ value, label, onSave, className = '', placeholder }: { value: string; label: string; onSave: (v: string) => void; className?: string; placeholder?: string }) {
  // while it is being typed in, the text is the person's; otherwise it is the brief's
  const [draft, setDraft] = useState<string | null>(null);
  const el = useRef<HTMLTextAreaElement>(null);
  const undo = useRef(false);
  const text = draft ?? value;

  // as tall as its text, at any width
  useLayoutEffect(() => {
    const t = el.current;
    if (!t) return;
    const fit = () => {
      t.style.height = '0';
      t.style.height = `${t.scrollHeight}px`;
    };
    fit();
    let w = t.clientWidth;
    const ro = new ResizeObserver(() => {
      if (t.clientWidth === w) return;
      w = t.clientWidth;
      fit();
    });
    ro.observe(t);
    return () => ro.disconnect();
  }, [text]);

  return (
    <textarea
      ref={el}
      className={`dw-edit ${className}`}
      rows={1}
      value={text}
      placeholder={placeholder}
      aria-label={label}
      maxLength={1200}
      onFocus={() => setDraft(value)}
      onChange={(e) => setDraft(e.target.value.replace(/\n/g, ' '))}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
          e.preventDefault();
          e.currentTarget.blur();
        } else if (e.key === 'Escape') {
          e.stopPropagation();
          undo.current = true;
          e.currentTarget.blur();
        }
      }}
      onBlur={() => {
        const next = draft?.replace(/\s+/g, ' ').trim();
        if (!undo.current && next !== undefined && next !== value) onSave(next);
        undo.current = false;
        setDraft(null);
      }}
    />
  );
}
