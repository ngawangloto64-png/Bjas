import { useSyncExternalStore } from 'react';

// Shared state of the opening animation (components/Intro.jsx), so that parts of the
// page that animate on arrival (the counting statistics on the home page) can wait
// until the animation has finished and the page is actually visible.
// The animation plays once per page load, only when the site is opened at its home
// address, and never for people who ask for reduced motion.
let playing = typeof window !== 'undefined'
  && window.location.pathname === '/'
  && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

const listeners = new Set();
const subscribe = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };

export const introWillPlay = () => playing;

export function finishIntro() {
  if (!playing) return;
  playing = false;
  listeners.forEach((fn) => fn());
}

// true once the opening animation is over (or straight away when it does not play)
export function useIntroDone() {
  return useSyncExternalStore(subscribe, () => !playing);
}
