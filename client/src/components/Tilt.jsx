// 3D tilt: the element leans toward the pointer with a moving light glare.
// Disabled for touch devices and for users who prefer reduced motion.
import { useRef } from 'react';

const reduced = () => typeof window !== 'undefined' && (window.matchMedia('(prefers-reduced-motion: reduce)').matches || window.matchMedia('(hover: none)').matches);

export default function Tilt({ children, className = '', max = 8, glare = true, scale = 1.015, as: Tag = 'div', ...rest }) {
  const ref = useRef(null);
  const move = (e) => {
    const el = ref.current;
    if (!el || reduced()) return;
    const r = el.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width;
    const py = (e.clientY - r.top) / r.height;
    el.style.transform = `perspective(900px) rotateX(${(0.5 - py) * max}deg) rotateY(${(px - 0.5) * max}deg) scale(${scale})`;
    el.style.setProperty('--gx', `${px * 100}%`);
    el.style.setProperty('--gy', `${py * 100}%`);
    el.style.setProperty('--go', '1');
  };
  const leave = () => {
    const el = ref.current;
    if (!el) return;
    el.style.transform = 'perspective(900px) rotateX(0deg) rotateY(0deg) scale(1)';
    el.style.setProperty('--go', '0');
  };
  return (
    <Tag ref={ref} onMouseMove={move} onMouseLeave={leave} className={`relative transition-transform duration-300 ease-out will-change-transform [transform-style:preserve-3d] ${className}`} {...rest}>
      {children}
      {glare && (
        <span aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-[inherit] transition-opacity duration-300"
          style={{ opacity: 'var(--go, 0)', background: 'radial-gradient(500px circle at var(--gx, 50%) var(--gy, 50%), rgba(255,255,255,0.35), transparent 45%)', mixBlendMode: 'soft-light' }} />
      )}
    </Tag>
  );
}
