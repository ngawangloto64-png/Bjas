import { useSite } from '../lib/site';
import { cx } from './ui';

// The journal's logo mark in the signed-in dashboard (the public header uses the banner).
// Shows the logo uploaded in Site configuration, or the
// bundled BJAS badge (public/logo.png: round, transparent outside the ring) when
// none is set. The badge has its own white face, so it reads on light and dark themes.
export const DEFAULT_LOGO = '/logo.png';

export default function Logo({ className, round = false }) {
  const site = useSite();
  const custom = site.img('logo');
  if (custom) return <img src={custom} alt="" className={cx('shrink-0 object-contain', round ? 'rounded-full' : 'rounded-2xl', className)} />;
  return <img src={DEFAULT_LOGO} alt="" className={cx('shrink-0 rounded-full object-cover drop-shadow-md', className)} />;
}
