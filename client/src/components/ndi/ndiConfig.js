// Bhutan NDI integration constants (from "Bhutan NDI UI Specifications v3").
// Override the links with VITE_* env vars when official URLs are confirmed by the NDI team.
export const NDI = {
  dark: '#124143',
  green: '#5AC994',
  gray: '#A1A0A0',
  popupBg: '#F8F8F8',
  // spec: "Watch video guide" → system-specific tutorial on the NDI YouTube channel, else the main NDI channel
  videoGuideUrl: import.meta.env.VITE_NDI_VIDEO_GUIDE_URL || 'https://www.youtube.com/results?search_query=Bhutan+NDI+wallet',
  playStoreUrl: import.meta.env.VITE_NDI_PLAY_STORE_URL || 'https://play.google.com/store/apps/details?id=com.bhutanndi',
  appStoreUrl: import.meta.env.VITE_NDI_APP_STORE_URL || 'https://apps.apple.com/bt/app/bhutan-ndi/id1645493166',
  supportEmail: 'ndifeedback@dhi.bt',
  supportPhone: '1199',
  // official assets – drop the files supplied by the NDI team into client/public/ndi/ with these names
  logo: '/ndi/ndi-logo.svg',
  logoOnDark: '/ndi/ndi-logo-white.svg',
  scanIcon: '/ndi/scan-icon.svg',
};
