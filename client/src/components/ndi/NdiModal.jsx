// Bhutan NDI "Scan QR code" (desktop) / "Deeplink" (mobile) popup – Bhutan NDI UI Specifications v3.
// Content order is fixed by the spec: Header → [Open Bhutan NDI Wallet button + OR, mobile only] → QR code →
// Instructions → Watch video guide → Download → Get Support, each block separated by 30px and centred.
// Popup #F8F8F8 (≈590px wide), Inter, title 18px semibold with "Bhutan NDI" in #5AC994.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import QRCode from 'qrcode';
import { CheckCircle2, Loader2, Mail, Phone, Play, RefreshCw, X } from 'lucide-react';
import { api } from '../../lib/api';
import { NDI } from './ndiConfig';

const isMobileDevice = () =>
  typeof window !== 'undefined' && (window.matchMedia('(max-width: 767px)').matches || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent));

function StoreBadge({ href, store }) {
  const google = store === 'google';
  return (
    <a href={href} target="_blank" rel="noreferrer" className="flex h-[46px] w-[160px] items-center gap-2 whitespace-nowrap rounded-lg bg-black px-3 text-white transition hover:bg-neutral-800">
      {google ? (
        <svg viewBox="0 0 24 24" className="h-6 w-6" aria-hidden="true"><path fill="#34A853" d="M3.6 2.2 13.3 12l-9.7 9.8c-.4-.2-.6-.6-.6-1.1V3.3c0-.5.2-.9.6-1.1Z" /><path fill="#FBBC04" d="m16.6 15.3-3.3-3.3 3.3-3.3 3.8 2.2c1 .6 1 1.6 0 2.2l-3.8 2.2Z" /><path fill="#EA4335" d="M3.6 21.8 13.3 12l3.3 3.3L5 21.9c-.6.3-1 .2-1.4-.1Z" /><path fill="#4285F4" d="M3.6 2.2c.4-.3.8-.4 1.4-.1l11.6 6.6L13.3 12 3.6 2.2Z" /></svg>
      ) : (
        <svg viewBox="0 0 24 24" className="h-6 w-6" fill="#fff" aria-hidden="true"><path d="M16.4 12.6c0-2.4 2-3.5 2-3.6-1.1-1.6-2.8-1.8-3.4-1.8-1.4-.2-2.8.8-3.5.8-.7 0-1.8-.8-3-.8-1.6 0-3 .9-3.8 2.3-1.6 2.8-.4 7 1.2 9.3.8 1.1 1.7 2.4 2.9 2.3 1.2 0 1.6-.7 3-.7s1.8.7 3 .7c1.3 0 2.1-1.1 2.8-2.3.9-1.3 1.3-2.6 1.3-2.6s-2.5-1-2.5-3.6ZM14.1 5.5c.6-.8 1.1-1.8 1-2.9-.9 0-2 .6-2.7 1.4-.6.7-1.1 1.7-1 2.8 1 .1 2.1-.5 2.7-1.3Z" /></svg>
      )}
      <span className="flex flex-col leading-tight">
        <span className="text-[9px] uppercase tracking-wide">{google ? 'Get it on' : 'Download on the'}</span>
        <span className="text-[15px] font-semibold">{google ? 'Google Play' : 'App Store'}</span>
      </span>
    </a>
  );
}

/**
 * Props: open, onClose, onVerified(statusResponse)
 * Creates an NDI proof request when opened, renders it as a QR code (with the NDI logo) and a wallet
 * deep link, and polls the API until the presentation is verified, rejected or expired.
 */
export default function NdiModal({ open, onClose, onVerified, purpose = 'login' }) {
  const [req, setReq] = useState(null);
  const [qr, setQr] = useState(null);
  const [status, setStatus] = useState('IDLE');
  const [error, setError] = useState(null);
  const [mobile, setMobile] = useState(isMobileDevice);
  const timer = useRef(null);
  const done = useRef(onVerified);
  done.current = onVerified;

  const stop = () => { if (timer.current) clearInterval(timer.current); timer.current = null; };

  const start = async () => {
    stop(); setError(null); setStatus('LOADING'); setQr(null);
    try {
      const r = await api.post('/auth/ndi/start', { purpose });
      setReq(r);
      setQr(await QRCode.toDataURL(r.qr || r.deepLink, { errorCorrectionLevel: 'H', margin: 0, width: 400, color: { dark: '#000000', light: '#FFFFFF' } }));
      setStatus('PENDING');
      timer.current = setInterval(async () => {
        try {
          const s = await api.get(`/auth/ndi/status/${r.threadId}`);
          if (s.status === 'PENDING') return;
          stop(); setStatus(s.status);
          if (s.status === 'VERIFIED') setTimeout(() => done.current(s), 600);
          else if (s.status === 'REJECTED') setError({
            DECLINED: 'The request was declined in the Bhutan NDI wallet.',
            NOT_VERIFIED: 'Bhutan NDI could not verify the shared credential.',
            BLOCKED: 'Bhutan NDI blocked this request for this service. Please contact support.',
            MISSING_CID: 'Your Foundational ID (ID Number) was not shared. Please try again.',
          }[s.reason] || 'Verification was declined or the CID could not be verified.');
        } catch (e) { stop(); setStatus('ERROR'); setError(e.message); }
      }, 2000);
    } catch (e) { setStatus('ERROR'); setError(e.message); }
  };

  useEffect(() => {
    if (!open) { stop(); return undefined; }
    start();
    const onResize = () => setMobile(isMobileDevice());
    const onKey = (e) => e.key === 'Escape' && onClose?.();
    window.addEventListener('resize', onResize);
    window.addEventListener('keydown', onKey);
    return () => { stop(); window.removeEventListener('resize', onResize); window.removeEventListener('keydown', onKey); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;
  const needsRefresh = ['EXPIRED', 'REJECTED', 'ERROR'].includes(status);

  // portal to <body>: glass (backdrop-filter) ancestors would otherwise trap position:fixed
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/40 p-4 backdrop-blur-sm sm:items-center" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className="flex w-full max-w-[590px] flex-col items-center gap-4">
        <div data-keep-light role="dialog" aria-modal="true" aria-labelledby="ndi-title" className="relative w-full rounded-3xl px-6 py-[30px] text-center shadow-2xl" style={{ backgroundColor: NDI.popupBg, fontFamily: 'Inter, ui-sans-serif, system-ui, sans-serif' }}>
          <button type="button" onClick={onClose} className="absolute right-4 top-4 rounded-full p-1.5 text-neutral-400 transition hover:bg-neutral-200 hover:text-neutral-700" aria-label="Close"><X className="h-5 w-5" /></button>

          <div className="flex flex-col items-center gap-[30px]">
            {/* Header */}
            <h2 id="ndi-title" className="text-[18px] font-semibold text-black">
              {mobile ? 'Login with ' : 'Scan with '}<span style={{ color: NDI.green }}>Bhutan NDI</span> Wallet
            </h2>

            {/* Mobile deeplink button + OR divider (mobile popup only) */}
            {mobile && (
              <div className="flex w-full flex-col items-center gap-[30px]">
                <a href={req?.deepLink || '#'} className="flex h-[50px] w-full max-w-[300px] items-center justify-center rounded-lg text-[16px] font-semibold text-white shadow-md transition hover:brightness-105" style={{ backgroundColor: NDI.green }}>
                  Open Bhutan NDI Wallet
                </a>
                <div className="flex w-full items-center gap-3 text-sm font-semibold" style={{ color: NDI.gray }}>
                  <span className="h-px flex-1 bg-neutral-300" />OR<span className="h-px flex-1 bg-neutral-300" />
                </div>
              </div>
            )}

            {/* QR code with the NDI logo */}
            <div className="relative rounded-3xl border-[5px] bg-white p-4" style={{ borderColor: NDI.green }}>
              <div className="relative h-[200px] w-[200px]">
                {qr ? <img src={qr} alt="Bhutan NDI QR code" className="h-full w-full" /> : <div className="flex h-full w-full items-center justify-center"><Loader2 className="h-8 w-8 animate-spin" style={{ color: NDI.green }} /></div>}
                {qr && <img src={NDI.logo} alt="" className="absolute left-1/2 top-1/2 h-12 w-12 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white p-0.5" />}
                {status === 'VERIFIED' && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center rounded-lg bg-white/95">
                    <CheckCircle2 className="h-14 w-14" style={{ color: NDI.green }} />
                    <p className="mt-2 text-sm font-semibold" style={{ color: NDI.dark }}>Verified</p>
                  </div>
                )}
                {needsRefresh && (
                  <button type="button" onClick={start} className="absolute inset-0 flex flex-col items-center justify-center rounded-lg bg-white/95 px-3 text-sm" style={{ color: NDI.dark }}>
                    <RefreshCw className="mb-2 h-8 w-8" style={{ color: NDI.green }} />
                    <span className="font-semibold">{status === 'EXPIRED' ? 'QR code expired' : 'Verification failed'}</span>
                    <span className="text-xs" style={{ color: NDI.gray }}>{error || 'Tap to generate a new code'}</span>
                  </button>
                )}
              </div>
            </div>

            {/* Instructions */}
            <ol className="max-w-[360px] space-y-1 text-left text-[16px] leading-snug" style={{ color: NDI.gray }}>
              <li>1. Open Bhutan NDI Wallet on your phone</li>
              <li>2. Tap the Scan button <img src={NDI.scanIcon} alt="scan" className="mx-0.5 inline h-6 w-6 align-middle" /> located on the menu bar and scan the QR code</li>
            </ol>

            {/* Watch video guide */}
            <a href={NDI.videoGuideUrl} target="_blank" rel="noreferrer"
              className="group flex h-[40px] min-w-[200px] items-center justify-center gap-3 rounded-full border-2 px-5 text-[16px] font-medium transition-colors hover:text-white"
              style={{ borderColor: NDI.green, color: NDI.green }}
              onMouseEnter={(e) => { e.currentTarget.style.backgroundColor = NDI.green; e.currentTarget.style.color = '#fff'; }}
              onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = 'transparent'; e.currentTarget.style.color = NDI.green; }}>
              Watch video guide
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-current"><Play className="ml-0.5 h-3 w-3 fill-white text-white" /></span>
            </a>

            {/* Download */}
            <div className="flex flex-col items-center gap-[10px]">
              <p className="text-[16px]" style={{ color: NDI.gray }}>Don&apos;t have the Bhutan NDI Wallet? <span className="font-bold" style={{ color: NDI.green }}>Download Now!</span></p>
              <div className="flex flex-wrap justify-center gap-3">
                <StoreBadge store="google" href={NDI.playStoreUrl} />
                <StoreBadge store="apple" href={NDI.appStoreUrl} />
              </div>
            </div>

            {/* Get support */}
            <div className="flex flex-col items-center gap-[10px]">
              <p className="text-[16px] font-medium" style={{ color: NDI.green }}>Get Support</p>
              <div className="flex flex-wrap items-center justify-center gap-5 text-[14px] text-black">
                <a href={`mailto:${NDI.supportEmail}`} className="flex items-center gap-1.5 hover:underline"><Mail className="h-4 w-4" style={{ color: NDI.green }} />{NDI.supportEmail}</a>
                <a href={`tel:${NDI.supportPhone}`} className="flex items-center gap-1.5 hover:underline"><Phone className="h-4 w-4" style={{ color: NDI.green }} />{NDI.supportPhone}</a>
              </div>
            </div>
          </div>
        </div>

      </div>
    </div>
  , document.body);
}
