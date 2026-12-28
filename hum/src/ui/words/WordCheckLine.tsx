import { placesLeft, checkWords, openWordCheck, timedRoughly, useWords } from '../../state/words';
import { useStudio } from '../../state/store';
import './words.css';

const count = (n: number) => (n === 1 ? '1 place to listen to' : `${n} places to listen to`);

/** one line on how sure Hum is of the words, and the way to put them right. Nothing without lyrics */
export function WordCheckLine() {
  const w = useWords();
  const sync = useStudio((s) => s.lyricsSync);
  const lines = useStudio((s) => s.lyrics?.lines);
  if (w.phase === 'none' && !sync) return null;
  const left = placesLeft(w, lines);
  const busy = !!sync || w.phase === 'checking';
  const frac = sync ? (sync.stage === 'listening' ? sync.frac : 0) : w.frac;
  const roughly = !busy && w.phase === 'ready' ? timedRoughly() : null;
  const say = busy
    ? `Listening to the words${frac ? `, ${Math.round(frac * 100)}%` : ''}`
    : w.phase === 'ready'
      ? w.by === 'person'
        ? 'You checked the words'
        : roughly
          ? 'Words checked, their times are rough'
          : 'Words checked against the singing'
      : w.phase === 'unchecked'
        ? 'The words aren’t checked yet'
        : w.trouble || (w.check?.verdict === 'wrong' ? 'These may be the wrong words' : left.length ? count(left.length) : 'The words need a listen');
  return (
    <div className={`wc-line ${w.phase}`} role="status">
      {busy ? <span className="spin" /> : <i className="wc-dot" aria-hidden />}
      <span className="wc-line-t" title={roughly?.say}>{say}</span>
      {!busy && (
        <button className="btn sm" onClick={() => (w.phase === 'unchecked' ? void checkWords() : void openWordCheck())}>
          {w.phase === 'unchecked' ? 'Check them' : w.phase === 'ready' ? 'Sing along' : 'Listen'}
        </button>
      )}
    </div>
  );
}
