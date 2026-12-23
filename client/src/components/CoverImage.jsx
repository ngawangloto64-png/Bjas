// Cover picture for the 3D books (home hero, archive shelf, issue page, admin previews).
// A picture close to the book's shape fills it (object-cover). A picture of a different shape –
// e.g. a landscape scan – is shown whole (object-contain) over a blurred copy of itself, so
// titles at the edges are never cropped and the book still looks fully covered.
import { useState } from 'react';
import { cx } from './ui';

const BOOK_RATIO = 210 / 290; // width / height of the book covers
const TOLERANCE = 0.12; // up to 12 % off the book shape still fills (slight crop is fine)

export default function CoverImage({ src, alt = '', ratio = BOOK_RATIO, className }) {
  const [fit, setFit] = useState('cover');
  const onLoad = (e) => {
    const { naturalWidth: w, naturalHeight: h } = e.currentTarget;
    if (w && h) setFit(Math.abs(w / h / ratio - 1) > TOLERANCE ? 'contain' : 'cover');
  };
  return (
    <div className={cx('relative overflow-hidden', className || 'h-full w-full')}>
      {fit === 'contain' && (
        <img src={src} alt="" aria-hidden="true" className="absolute inset-0 h-full w-full scale-125 object-cover opacity-90 blur-xl saturate-150" />
      )}
      <img src={src} alt={alt} onLoad={onLoad} className={cx('relative h-full w-full', fit === 'contain' ? 'object-contain drop-shadow-[0_4px_10px_rgba(0,0,0,0.25)]' : 'object-cover')} />
    </div>
  );
}
