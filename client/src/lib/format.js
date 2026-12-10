export const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');
export const fmtDateTime = (d) => (d ? new Date(d).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
export const fmtSize = (n) => (n == null ? '' : n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1048576).toFixed(1)} MB`);
export const daysLeft = (d) => (d ? Math.ceil((new Date(d) - new Date()) / 86400000) : null);
export const humanize = (s) => String(s || '').toLowerCase().replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
export const ROLE_LABELS = {
  SYSTEM_ADMIN: 'System Admin', EIC: 'Editor-in-Chief', EDITORIAL_BOARD: 'Editorial Board', REVIEWER: 'Reviewer', COPY_EDITOR: 'Copy Editor',
  PUBLISHER: 'Publisher', AUTHOR: 'Author / Researcher', MEMBER_SECRETARY: 'Member Secretary (NLRC)', LRAC_MEMBER_SECRETARY: 'LRAC Member Secretary',
  COMMITTEE_MEMBER: 'LRTC / LRAC Committee', ABSTRACT_MANAGER: 'Abstract Manager', ABSTRACT_COMMITTEE: 'Abstract Committee', MANAGEMENT: 'Management', WEB_MANAGER: 'Web Manager',
};
