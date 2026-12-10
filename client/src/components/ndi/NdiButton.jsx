// "Login with Bhutan NDI" button – Bhutan NDI UI Specifications v3:
//  • always shows the NDI logo, content centred, ≥10px between logo and text
//  • two colour options: filled #124143 with #FFFFFF text, or #FFFFFF with #124143 text + border
//  • border #124143 ≥1px; default 330×50 (flexible); shape follows the site's buttons (rounded rectangle here)
//  • hover: lift slightly and add a shadow
import { NDI } from './ndiConfig';

export default function NdiButton({ label = 'Login with Bhutan NDI', variant = 'filled', onClick, disabled, className = '', type = 'button' }) {
  const filled = variant === 'filled';
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      style={{ backgroundColor: filled ? NDI.dark : '#FFFFFF', color: filled ? '#FFFFFF' : NDI.dark, borderColor: NDI.dark, fontFamily: 'Inter, ui-sans-serif, system-ui, sans-serif' }}
      className={`inline-flex h-[50px] w-full max-w-[330px] items-center justify-center gap-[10px] rounded-lg border px-5 text-[15px] font-medium transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_10px_20px_-6px_rgba(18,65,67,0.45)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#5AC994] focus-visible:ring-offset-2 active:translate-y-0 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:translate-y-0 disabled:hover:shadow-none ${className}`}
    >
      <img src={filled ? NDI.logoOnDark : NDI.logo} alt="Bhutan NDI" className="h-7 w-7 shrink-0" />
      <span>{label}</span>
    </button>
  );
}
