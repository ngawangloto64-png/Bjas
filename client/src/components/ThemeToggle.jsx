// Light/dark switch: a recessed pill track with a glossy raised knob that slides across.
// Dark: pixel-art moon with a soft blue under-glow. Light: pixel-art sun with a warm glow.
import { useTheme } from '../lib/theme';

// 1 = solid pixel, 2 = dimmer pixel (gives the dithered texture of the reference design)
const MOON = [
  '..1111..',
  '.11121..',
  '1121....',
  '112.....',
  '121.....',
  '1121....',
  '.11211..',
  '..1111..',
];
const SUN = [
  '...1....',
  '.1...1..',
  '...11...',
  '1.1121.1',
  '..1211..',
  '...11...',
  '.1...1..',
  '...1....',
];

function PixelIcon({ grid, color, className }) {
  const px = 2.5;
  return (
    <svg viewBox={`0 0 ${grid[0].length * px} ${grid.length * px}`} className={className} aria-hidden="true" shapeRendering="crispEdges">
      {grid.flatMap((row, y) => [...row].map((c, x) => (c === '.' ? null : (
        <rect key={`${x}-${y}`} x={x * px} y={y * px} width={px - 0.35} height={px - 0.35} fill={color} opacity={c === '2' ? 0.45 : 1} />
      ))))}
    </svg>
  );
}

export default function ThemeToggle({ className = '' }) {
  const { theme, toggle } = useTheme();
  const dark = theme === 'dark';
  return (
    <button
      type="button"
      role="switch"
      aria-checked={dark}
      aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={dark ? 'Light mode' : 'Dark mode'}
      onClick={toggle}
      className={`group relative inline-flex h-9 w-[68px] shrink-0 items-center rounded-[14px] p-[3px] transition-colors duration-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
        dark ? 'bg-[#0c0d12] shadow-[inset_0_2px_6px_rgba(0,0,0,0.9),0_0_0_1px_rgba(255,255,255,0.06)]' : 'bg-[#e4e9f0] shadow-[inset_0_2px_5px_rgba(15,23,42,0.18),0_0_0_1px_rgba(15,23,42,0.06)]'
      } ${className}`}
    >
      {/* knob */}
      <span
        className={`relative flex h-[30px] w-[30px] items-center justify-center rounded-[11px] border transition-all duration-500 [transition-timing-function:cubic-bezier(0.34,1.56,0.64,1)] group-active:scale-95 ${
          dark
            ? 'translate-x-0 border-white/15 bg-gradient-to-b from-[#3a3d47] to-[#1b1d24] shadow-[0_4px_10px_rgba(0,0,0,0.6),0_6px_18px_-2px_rgba(122,134,255,0.75),inset_0_1px_0_rgba(255,255,255,0.18)]'
            : 'translate-x-[32px] border-white bg-gradient-to-b from-white to-[#eef1f6] shadow-[0_3px_8px_rgba(15,23,42,0.2),0_6px_16px_-2px_rgba(245,176,65,0.7),inset_0_1px_0_#fff]'
        }`}
      >
        {/* blue/amber light spill under the knob */}
        <span className={`pointer-events-none absolute -bottom-1 left-1/2 h-2 w-7 -translate-x-1/2 rounded-full blur-[5px] transition-colors duration-500 ${dark ? 'bg-[#8a94ff]/80' : 'bg-[#f5b041]/70'}`} />
        <span className="relative h-[16px] w-[16px]">
          <PixelIcon grid={MOON} color="#f1f3ff" className={`absolute inset-0 h-full w-full transition-all duration-500 ${dark ? 'rotate-0 scale-100 opacity-100' : '-rotate-90 scale-50 opacity-0'}`} />
          <PixelIcon grid={SUN} color="#e8912d" className={`absolute inset-0 h-full w-full transition-all duration-500 ${dark ? 'rotate-90 scale-50 opacity-0' : 'rotate-0 scale-100 opacity-100'}`} />
        </span>
        {dark && <span className="absolute right-[3px] top-[3px] h-[3px] w-[3px] animate-pulse bg-white/80" aria-hidden="true" />}
      </span>
    </button>
  );
}
