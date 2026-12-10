// Thin fetch wrapper: attaches the session token (or verified guest token) and the active role.
const TOKEN_KEY = 'bjas.token';
const ROLE_KEY = 'bjas.activeRole';
const GUEST_KEY = 'bjas.guestToken';

const store = {
  get: (k) => { try { return sessionStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { v == null ? sessionStorage.removeItem(k) : sessionStorage.setItem(k, v); } catch { /* storage unavailable */ } },
};

export const session = {
  get token() { return store.get(TOKEN_KEY); },
  set token(v) { store.set(TOKEN_KEY, v); },
  get role() { return store.get(ROLE_KEY); },
  set role(v) { store.set(ROLE_KEY, v); },
  get guestToken() { return store.get(GUEST_KEY); },
  set guestToken(v) { store.set(GUEST_KEY, v); },
};

export class ApiError extends Error {
  constructor(status, message, details) { super(message); this.status = status; this.details = details; }
}

function headers(extra = {}) {
  const h = { ...extra };
  const token = session.token || session.guestToken;
  if (token) h.Authorization = `Bearer ${token}`;
  if (session.role && session.token) h['X-Active-Role'] = session.role;
  return h;
}

async function request(method, path, body, { form } = {}) {
  const opts = { method, headers: headers(form || body === undefined ? {} : { 'Content-Type': 'application/json' }) };
  if (form) opts.body = form;
  else if (body !== undefined) opts.body = JSON.stringify(body);
  const res = await fetch(`/api${path}`, opts);
  const text = await res.text();
  let data;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok) {
    if (res.status === 401 && session.token && !path.startsWith('/auth/')) { session.token = null; window.dispatchEvent(new Event('bjas:logout')); }
    throw new ApiError(res.status, data?.error || `Request failed (${res.status})`, data?.details);
  }
  return data;
}

export const api = {
  get: (p, params) => request('GET', params ? `${p}?${qs(params)}` : p),
  post: (p, b) => request('POST', p, b ?? {}),
  put: (p, b) => request('PUT', p, b ?? {}),
  del: (p) => request('DELETE', p),
  upload: (p, form) => request('POST', p, undefined, { form }),
  uploadPut: (p, form) => request('PUT', p, undefined, { form }),
};

export function qs(params = {}) {
  return new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v != null && v !== undefined)).toString();
}

// authenticated binary download (files are access-controlled, so <a href> cannot be used)
export async function download(path, fallbackName = 'download') {
  const res = await fetch(`/api${path}`, { headers: headers() });
  if (!res.ok) { let msg = 'Download failed'; try { msg = (await res.json()).error; } catch { /* ignore */ } throw new ApiError(res.status, msg); }
  const blob = await res.blob();
  const cd = res.headers.get('Content-Disposition') || '';
  const name = decodeURIComponent((/filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(cd) || [])[1] || fallbackName);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function openBlob(path) {
  const res = await fetch(`/api${path}`, { headers: headers() });
  if (!res.ok) throw new ApiError(res.status, 'Could not open file');
  const url = URL.createObjectURL(await res.blob());
  window.open(url, '_blank', 'noopener');
}

export const publicImage = (file) => (file ? `/api/public/uploads/${file}` : null);
