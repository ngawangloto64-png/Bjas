import { useEffect, useState } from 'react';
import { useSite } from '../lib/site';

// Opening animation, played when the website is opened at its home address:
//   1. the logo appears inside a round disc
//   2. a border ring draws once around it
//   3. the publisher names slide in one after another
// then the screen fades to reveal the site. Timings live in index.css (bjas-intro-*).
// It plays once per page load (not when moving between pages), can be skipped with a
// click or a key press, and is left out for people who ask for reduced motion.
const HOLD_MS = 4200; // logo + ring + three names, then a short pause
const FADE_MS = 600;

const shouldPlay = () => typeof window !== 'undefined'
  && window.location.pathname === '/'
  && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

let played = false;

export default function Intro() {
  const site = useSite();
  const [phase, setPhase] = useState(() => (!played && shouldPlay() ? 'play' : 'done'));

  useEffect(() => {
    if (phase === 'done') return undefined;
    played = true;
    const timer = setTimeout(() => setPhase(phase === 'play' ? 'out' : 'done'), phase === 'play' ? HOLD_MS : FADE_MS);
    return () => clearTimeout(timer);
  }, [phase]);

  useEffect(() => {
    if (phase === 'done') return undefined;
    const root = document.documentElement;
    const before = root.style.overflow;
    root.style.overflow = 'hidden'; // no scrolling the page behind the animation
    const skip = () => setPhase((p) => (p === 'play' ? 'out' : p));
    window.addEventListener('keydown', skip);
    return () => { root.style.overflow = before; window.removeEventListener('keydown', skip); };
  }, [phase]);

  if (phase === 'done') return null;
  const names = String(site.publisherLine || '').split('·').map((s) => s.trim()).filter(Boolean);
  return (
    <div className={`bjas-intro${phase === 'out' ? ' bjas-intro--out' : ''}`} role="dialog" aria-label={site.journalName} onClick={() => setPhase('out')}>
      <div className="bjas-intro__stage">
        <div className="bjas-intro__mark">
          <svg className="bjas-intro__ring" viewBox="0 0 100 100" aria-hidden="true">
            <circle className="bjas-intro__track" cx="50" cy="50" r="48" />
            <circle className="bjas-intro__stroke" cx="50" cy="50" r="48" pathLength="1" />
          </svg>
          <img className="bjas-intro__logo" src={site.img('introLogo') || '/moal-logo.png'} alt="" />
        </div>
        <ul className="bjas-intro__names">
          {names.map((n, i) => <li key={n} style={{ animationDelay: `${1.7 + i * 0.45}s` }}>{n}</li>)}
        </ul>
      </div>
      <button type="button" className="bjas-intro__skip">Skip</button>
    </div>
  );
}
