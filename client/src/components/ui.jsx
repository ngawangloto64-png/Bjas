/* Shared UI kit (Tailwind). Keep pages consistent by composing these. */
import { Children, createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import clsx from 'clsx';
import { AlertCircle, CheckCircle2, ChevronDown, ChevronRight, FileText, Loader2, SlidersHorizontal, Upload, X } from 'lucide-react';
import { fmtDate, fmtSize } from '../lib/format';

export const cx = clsx;

// ── buttons ──────────────────────────────────────────────────────────────────
const variants = {
  primary: 'bg-gradient-to-b from-brand-500 to-brand-700 text-white shadow-md shadow-brand-700/25 hover:from-brand-500 hover:to-brand-600 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none',
  secondary: 'glass-input text-slate-700 border border-white/80 shadow-sm ring-1 ring-slate-900/5 hover:bg-white disabled:text-slate-400',
  danger: 'bg-gradient-to-b from-red-500 to-red-600 text-white shadow-md shadow-red-600/25 hover:to-red-700 disabled:from-red-300 disabled:to-red-300',
  success: 'bg-gradient-to-b from-emerald-500 to-emerald-600 text-white shadow-md shadow-emerald-600/25 hover:to-emerald-700 disabled:from-emerald-300 disabled:to-emerald-300',
  ghost: 'text-slate-600 hover:bg-white/60',
  link: 'text-brand-600 hover:underline px-0 py-0',
};
export function Button({ variant = 'primary', size = 'md', loading, icon: Icon, className, children, ...p }) {
  return (
    <button
      type="button"
      {...p}
      disabled={p.disabled || loading}
      className={cx('inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-all active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 disabled:cursor-not-allowed',
        size === 'sm' ? 'px-2.5 py-1.5 text-xs' : 'px-4 py-2 text-sm', variants[variant], className)}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : Icon ? <Icon className="h-4 w-4" /> : null}
      {children}
    </button>
  );
}
export function LinkButton({ to, variant = 'primary', icon: Icon, className, children }) {
  return (
    <Link to={to} className={cx('inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-all', variants[variant], className)}>
      {Icon && <Icon className="h-4 w-4" />}{children}
    </Link>
  );
}

// ── form controls ────────────────────────────────────────────────────────────
const inputCls = 'block w-full rounded-lg border border-slate-300/70 glass-input px-3 py-2 text-sm shadow-sm placeholder:text-slate-400 transition focus:border-brand-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-500/30 disabled:bg-slate-100/70 disabled:text-slate-500';

// `group` renders a <div role="group"> instead of a <label>: required for composite controls
// (radio sets, multi-selects, phone code+number, drop zones) because a <label> around other
// labels/inputs makes the browser re-dispatch clicks and cancels selections.
export function Field({ label, required, hint, error, children, className, group = false }) {
  const Tag = group ? 'div' : 'label';
  return (
    <Tag className={cx('block', className)} {...(group ? { role: 'group', 'aria-label': typeof label === 'string' ? label : undefined } : {})}>
      {label && <span className="mb-1 block text-sm font-medium text-slate-700">{label}{required && <span className="text-red-600"> *</span>}</span>}
      {children}
      {hint && !error && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
      {error && <span className="mt-1 block text-xs text-red-600">{error}</span>}
    </Tag>
  );
}
export function Input({ label, required, hint, error, className, ...p }) {
  const el = <input {...p} required={required} className={cx(inputCls, p.readOnly && 'cursor-not-allowed bg-slate-100/80! text-slate-600 focus:ring-0! focus:border-slate-300/70!')} />;
  return label ? <Field {...{ label, required, hint, error, className }}>{el}</Field> : el;
}
export function Textarea({ label, required, hint, error, className, rows = 4, ...p }) {
  const el = <textarea rows={rows} {...p} className={inputCls} />;
  return label ? <Field {...{ label, required, hint, error, className }}>{el}</Field> : el;
}
export function Select({ label, required, hint, error, className, options = [], placeholder = 'Select…', ...p }) {
  const el = (
    <select {...p} className={inputCls}>
      {placeholder !== false && <option value="">{placeholder}</option>}
      {options.map((o) => <option key={o.value ?? o.id} value={o.value ?? o.id}>{o.label}</option>)}
    </select>
  );
  return label ? <Field {...{ label, required, hint, error, className }}>{el}</Field> : el;
}
export function Checkbox({ label, className, ...p }) {
  return (
    <label className={cx('flex items-start gap-2 text-sm text-slate-700', className)}>
      <input type="checkbox" {...p} className="mt-0.5 h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500" />
      <span>{label}</span>
    </label>
  );
}
export function YesNo({ label, value, onChange, required, disabled }) {
  return (
    <Field label={label} required={required} group>
      <div className="flex gap-4 pt-1">
        {[['Yes', true], ['No', false]].map(([l, v]) => (
          <label key={l} className="flex items-center gap-1.5 text-sm">
            <input type="radio" disabled={disabled} checked={value === v} onChange={() => onChange(v)} className="h-4 w-4 text-brand-600" /> {l}
          </label>
        ))}
      </div>
    </Field>
  );
}

// options: [{id,label}]  value: number[]
export function MultiSelect({ label, required, hint, options = [], value = [], onChange, placeholder = 'Select…', disabled }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    const h = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);
  const sel = options.filter((o) => value.includes(o.id));
  const toggle = (id) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);
  return (
    <Field label={label} required={required} hint={hint} group>
      <div className="relative" ref={ref}>
        <button type="button" disabled={disabled} onClick={() => setOpen((o) => !o)} className={cx(inputCls, 'flex min-h-[38px] flex-wrap items-center gap-1 text-left')}>
          {sel.length ? sel.map((o) => (
            <span key={o.id} className="inline-flex items-center gap-1 rounded-md bg-brand-100/80 px-2 py-0.5 text-xs text-brand-700">
              {o.label}
              {!disabled && <X className="h-3 w-3 cursor-pointer" onClick={(e) => { e.stopPropagation(); toggle(o.id); }} />}
            </span>
          )) : <span className="text-slate-400">{placeholder}</span>}
          <ChevronDown className="ml-auto h-4 w-4 text-slate-400" />
        </button>
        {open && (
          <div className="glass-strong absolute z-20 mt-1 max-h-60 w-full overflow-auto rounded-lg py-1">
            {options.map((o) => (
              <label key={o.id} className="flex cursor-pointer items-center gap-2 px-3 py-1.5 text-sm hover:bg-brand-50/70">
                <input type="checkbox" checked={value.includes(o.id)} onChange={() => toggle(o.id)} className="h-4 w-4" />
                <span className="flex-1">{o.label}</span>
                {o.hint && <span className="text-xs text-slate-400">{o.hint}</span>}
              </label>
            ))}
            {!options.length && <div className="px-3 py-2 text-sm text-slate-400">No options</div>}
          </div>
        )}
      </div>
    </Field>
  );
}

// tag input for keywords
export function TagInput({ label, required, value = [], onChange, placeholder = 'Type and press Enter' }) {
  const [text, setText] = useState('');
  const add = () => { const t = text.trim(); if (t && !value.includes(t)) onChange([...value, t]); setText(''); };
  return (
    <Field label={label} required={required} hint="Press Enter or comma to add more than one" group>
      <div className={cx(inputCls, 'flex flex-wrap gap-1')}>
        {value.map((t) => (
          <span key={t} className="inline-flex items-center gap-1 rounded-md bg-slate-200/70 px-2 py-0.5 text-xs">{t}<X className="h-3 w-3 cursor-pointer" onClick={() => onChange(value.filter((x) => x !== t))} /></span>
        ))}
        <input value={text} onChange={(e) => setText(e.target.value)} onBlur={add} placeholder={value.length ? '' : placeholder}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(); } }} className="min-w-[8rem] flex-1 border-0 p-0 text-sm focus:outline-none focus:ring-0" />
      </div>
    </Field>
  );
}

export function PhoneInput({ label = 'Contact number', required, code, number, onChange, codes = ['+975', '+91', '+977', '+880', '+66', '+81', '+61', '+1', '+44'] }) {
  return (
    <Field label={label} required={required} hint="Select the country code, then enter the number" group>
      <div className="flex gap-2">
        <select value={code || ''} onChange={(e) => onChange({ code: e.target.value, number })} className={cx(inputCls, 'w-28')}>
          <option value="">Code</option>
          {codes.map((c) => <option key={c}>{c}</option>)}
        </select>
        <input inputMode="numeric" value={number || ''} disabled={!code} placeholder={code ? 'Number' : 'Select code first'} onChange={(e) => onChange({ code, number: e.target.value.replace(/[^\d]/g, '') })} className={inputCls} />
      </div>
    </Field>
  );
}

export function FilePicker({ label, required, hint, accept, multiple, onFiles, disabled }) {
  const ref = useRef(null);
  const [over, setOver] = useState(false);
  return (
    <Field label={label} required={required} hint={hint} group>
      <div
        onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); if (!disabled) onFiles([...e.dataTransfer.files]); }}
        onClick={() => !disabled && ref.current?.click()}
        className={cx('glass-input flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-5 text-sm text-slate-500 transition', over ? 'border-brand-500 bg-brand-50/80' : 'border-slate-300/80 hover:border-brand-300 hover:bg-white/80', disabled && 'cursor-not-allowed opacity-60')}
      >
        <Upload className="mb-1 h-5 w-5" />
        <span>Drop file{multiple ? 's' : ''} here or <span className="text-brand-600 underline">browse</span></span>
        {accept && <span className="text-xs text-slate-400">{accept}</span>}
        <input ref={ref} type="file" className="hidden" accept={accept} multiple={multiple} onChange={(e) => { onFiles([...e.target.files]); e.target.value = ''; }} />
      </div>
    </Field>
  );
}

export function FileList({ files = [], onDownload, onRemove, empty = 'No files' }) {
  if (!files.length) return <p className="text-sm text-slate-400">{empty}</p>;
  return (
    <ul className="glass divide-y divide-slate-200/60 overflow-hidden rounded-xl">
      {files.map((f) => (
        <li key={f.id} className="flex items-center gap-3 px-3 py-2 text-sm">
          <FileText className="h-4 w-4 shrink-0 text-slate-400" />
          <button type="button" className="min-w-0 flex-1 truncate text-left text-brand-700 hover:underline" onClick={() => onDownload?.(f)}>{f.originalName}</button>
          {f.badge && <Badge>{f.badge}</Badge>}
          <span className="hidden text-xs text-slate-400 sm:inline">{[f.fileType, fmtSize(f.size), fmtDate(f.createdAt)].filter(Boolean).join(' · ')}</span>
          {onRemove && <button type="button" onClick={() => onRemove(f)} className="text-slate-400 hover:text-red-600" aria-label="Remove"><X className="h-4 w-4" /></button>}
        </li>
      ))}
    </ul>
  );
}

// ── layout primitives ────────────────────────────────────────────────────────
export function Card({ title, actions, children, className, bodyClass }) {
  return (
    <section className={cx('glass rounded-2xl', className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-white/60 px-5 py-3">
          <h2 className="text-sm font-semibold text-slate-800">{title}</h2>
          <div className="flex flex-wrap gap-2">{actions}</div>
        </header>
      )}
      <div className={cx('p-4 sm:p-5', bodyClass)}>{children}</div>
    </section>
  );
}
export function PageHeader({ title, subtitle, actions, back }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        {back && <Link to={back} className="text-xs text-brand-600 hover:underline">← Back</Link>}
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{title}</h1>
        {subtitle && <p className="mt-0.5 text-sm text-slate-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}
export function Grid({ cols = 2, children, className }) {
  return <div className={cx('grid gap-4', { 1: '', 2: 'sm:grid-cols-2', 3: 'sm:grid-cols-2 lg:grid-cols-3', 4: 'sm:grid-cols-2 lg:grid-cols-4' }[cols], className)}>{children}</div>;
}
export function Section({ title, children, description }) {
  return (
    <div className="space-y-3">
      <div className="border-b border-slate-200 pb-1">
        <h3 className="text-sm font-semibold uppercase tracking-wide text-brand-700">{title}</h3>
        {description && <p className="text-xs text-slate-500">{description}</p>}
      </div>
      {children}
    </div>
  );
}
export function DL({ items }) {
  return (
    <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
      {items.filter(Boolean).map(([k, v]) => (
        <div key={k}><dt className="text-xs font-medium uppercase text-slate-500">{k}</dt><dd className="mt-0.5 text-sm text-slate-800">{v ?? '—'}</dd></div>
      ))}
    </dl>
  );
}

const tones = { gray: 'bg-slate-500/10 text-slate-700 ring-slate-500/20', blue: 'bg-blue-500/10 text-blue-800 ring-blue-500/25', green: 'bg-emerald-500/10 text-emerald-800 ring-emerald-500/25', red: 'bg-red-500/10 text-red-800 ring-red-500/25', amber: 'bg-amber-500/15 text-amber-800 ring-amber-500/30', purple: 'bg-violet-500/10 text-violet-800 ring-violet-500/25' };
export function Badge({ tone = 'gray', children, className }) {
  return <span className={cx('inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset backdrop-blur-sm', tones[tone], className)}>{children}</span>;
}
export function statusTone(code = '') {
  if (/PUBLISHED|APPROVED|ACCEPTED$/.test(code)) return 'green';
  if (/REJECT|WITHDRAWN/.test(code)) return 'red';
  if (/REVISION|RETURNED|PROOFREAD/.test(code)) return 'amber';
  if (/DRAFT/.test(code)) return 'gray';
  return 'blue';
}
export function StatusBadge({ code, label }) { return <Badge tone={statusTone(code)}>{label || code}</Badge>; }

export function Spinner({ label = 'Loading…' }) {
  return <div className="flex items-center justify-center gap-2 py-10 text-sm text-slate-500"><Loader2 className="h-5 w-5 animate-spin" />{label}</div>;
}
export function Empty({ title = 'Nothing here yet', children }) {
  return <div className="glass rounded-2xl px-6 py-10 text-center text-sm text-slate-500"><p className="font-medium text-slate-600">{title}</p>{children}</div>;
}
export function ErrorBox({ error }) {
  if (!error) return null;
  return <div className="flex items-start gap-2 rounded-lg border border-red-200/80 bg-red-50/80 px-3 py-2 text-sm text-red-700 backdrop-blur"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{error.message || String(error)}</div>;
}
export function Notice({ tone = 'blue', children }) {
  const c = { blue: 'border-blue-200/80 bg-blue-50/70 text-blue-800', amber: 'border-amber-200/80 bg-amber-50/70 text-amber-800', green: 'border-emerald-200/80 bg-emerald-50/70 text-emerald-800', red: 'border-red-200/80 bg-red-50/70 text-red-800' }[tone];
  return <div className={cx('rounded-lg border px-3 py-2 text-sm backdrop-blur', c)}>{children}</div>;
}

// ── table ────────────────────────────────────────────────────────────────────
// columns: [{ key, label, render?(row), className? }]
// Desktop: classic table. Phones (< sm): each row becomes a tappable card – the first column is the
// card title, the other labelled columns become "label: value" lines and unlabelled columns
// (row actions) sit at the bottom. A column can opt out of the card with `mobile: false`.
export function Table({ columns, rows, onRowClick, empty = 'No records found', rowKey = 'id' }) {
  const cell = (c, r) => (c.render ? c.render(r) : r[c.key] ?? '—');
  const [head, ...rest] = columns.filter((c) => c.mobile !== false);
  const details = rest.filter((c) => c.label);
  const actions = rest.filter((c) => !c.label);
  return (
    <>
      <div className="glass hidden overflow-x-auto rounded-2xl sm:block">
        <table className="min-w-full divide-y divide-slate-200/70 text-sm">
          <thead className="bg-white/50">
            <tr>{columns.map((c) => <th key={c.key} className={cx('whitespace-nowrap px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-slate-500', c.className)}>{c.label}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-slate-200/50">
            {rows?.length ? rows.map((r, i) => (
              <tr key={r[rowKey] ?? i} onClick={onRowClick ? () => onRowClick(r) : undefined} className={cx('transition-colors', onRowClick && 'cursor-pointer hover:bg-white/70')}>
                {columns.map((c) => <td key={c.key} className={cx('px-3 py-2 align-top', c.className)}>{cell(c, r)}</td>)}
              </tr>
            )) : <tr><td colSpan={columns.length} className="px-3 py-8 text-center text-slate-400">{empty}</td></tr>}
          </tbody>
        </table>
      </div>
      <ul className="space-y-2.5 sm:hidden">
        {rows?.length ? rows.map((r, i) => (
          <li key={r[rowKey] ?? i}
            onClick={onRowClick ? () => onRowClick(r) : undefined}
            onKeyDown={onRowClick ? (e) => { if (e.key === 'Enter') onRowClick(r); } : undefined}
            tabIndex={onRowClick ? 0 : undefined} role={onRowClick ? 'button' : undefined}
            className={cx('glass rounded-2xl p-4 text-sm transition active:scale-[0.99]', onRowClick && 'cursor-pointer')}>
            {head && (
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1 font-medium text-slate-900">{cell(head, r)}</div>
                {onRowClick && <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-slate-300" />}
              </div>
            )}
            {details.length > 0 && (
              <dl className="mt-2.5 space-y-1.5">
                {details.map((c) => {
                  const v = cell(c, r);
                  if (v == null || v === false || v === '' || v === '—') return null;
                  return (
                    <div key={c.key} className="flex items-start justify-between gap-3">
                      <dt className="shrink-0 pt-px text-[11px] font-semibold uppercase tracking-wide text-slate-400">{c.label}</dt>
                      <dd className="min-w-0 text-right text-slate-700 [&>*]:ml-auto">{v}</dd>
                    </div>
                  );
                })}
              </dl>
            )}
            {actions.length > 0 && <div className="mt-3 flex flex-wrap justify-end gap-2 border-t border-slate-200/60 pt-3" onClick={(e) => e.stopPropagation()}>{actions.map((c) => <div key={c.key}>{cell(c, r)}</div>)}</div>}
          </li>
        )) : <li className="glass rounded-2xl px-3 py-8 text-center text-sm text-slate-400">{empty}</li>}
      </ul>
    </>
  );
}

// Filter bar: all controls in a grid on larger screens; on phones only the first control
// (usually search) is shown with a "Filters" button that reveals the rest.
export function FilterBar({ children, className, cols = 'sm:grid-cols-2 lg:grid-cols-4', activeCount = 0, plain = false }) {
  const [open, setOpen] = useState(false);
  const [first, ...more] = Children.toArray(children);
  return (
    <div className={cx('mb-4 grid grid-cols-[minmax(0,1fr)_auto] gap-3', !plain && 'glass rounded-2xl p-3', cols, className)}>
      <div className="min-w-0">{first}</div>
      {more.length > 0 && (
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open}
          className={cx('inline-flex items-center gap-1.5 self-stretch rounded-lg px-3 text-sm font-medium ring-1 transition sm:hidden', open || activeCount ? 'bg-brand-600 text-white ring-brand-600' : 'bg-white/70 text-slate-700 ring-slate-900/10')}>
          <SlidersHorizontal className="h-4 w-4" />{activeCount > 0 ? activeCount : 'Filters'}
        </button>
      )}
      {more.map((c, i) => <div key={i} className={cx('col-span-2 min-w-0 sm:col-span-1', open ? 'block' : 'hidden sm:block')}>{c}</div>)}
    </div>
  );
}
export function Pager({ page, pageSize, total, onPage }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;
  return (
    <div className="mt-3 flex items-center justify-end gap-2 text-sm text-slate-600">
      <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</Button>
      <span>Page {page} of {pages}</span>
      <Button size="sm" variant="secondary" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</Button>
    </div>
  );
}

// ── modal & confirm ──────────────────────────────────────────────────────────
export function Modal({ open, title, onClose, children, footer, size = 'md' }) {
  useEffect(() => {
    if (!open) return undefined;
    const h = (e) => e.key === 'Escape' && onClose?.();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [open, onClose]);
  if (!open) return null;
  // portal to <body>: glass (backdrop-filter) ancestors would otherwise trap position:fixed
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/30 p-4 backdrop-blur-sm sm:items-center" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div role="dialog" aria-modal="true" className={cx('glass-strong w-full rounded-2xl', { sm: 'max-w-md', md: 'max-w-2xl', lg: 'max-w-4xl' }[size])}>
        <header className="flex items-center justify-between border-b border-white/70 px-5 py-3">
          <h2 className="font-semibold text-slate-900">{title}</h2>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-600" aria-label="Close"><X className="h-5 w-5" /></button>
        </header>
        <div className="max-h-[70vh] overflow-y-auto px-5 py-4">{children}</div>
        {footer && <footer className="flex flex-wrap justify-end gap-2 border-t border-white/70 bg-white/30 px-5 py-3 rounded-b-2xl">{footer}</footer>}
      </div>
    </div>
  , document.body);
}

// ── tabs ─────────────────────────────────────────────────────────────────────
export function Tabs({ tabs, value, onChange }) {
  return (
    <div className="glass mb-4 flex w-fit max-w-full gap-1 overflow-x-auto rounded-xl p-1">
      {tabs.map((t) => (
        <button key={t.value} type="button" onClick={() => onChange(t.value)}
          className={cx('whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium transition', value === t.value ? 'bg-white text-brand-700 shadow-sm ring-1 ring-slate-900/5' : 'text-slate-500 hover:bg-white/50 hover:text-slate-700')}>
          {t.label}{t.count != null && <span className="ml-1.5 rounded-full bg-slate-500/10 px-1.5 text-xs">{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

// ── timeline (workflow history) ──────────────────────────────────────────────
export function Timeline({ items = [] }) {
  if (!items.length) return <p className="text-sm text-slate-400">No history yet</p>;
  return (
    <ol className="relative space-y-4 border-l border-brand-200/70 pl-5">
      {items.map((h) => (
        <li key={h.id} className="relative">
          <span className="absolute -left-[25px] top-1 h-2.5 w-2.5 rounded-full border-2 border-white bg-brand-500 ring-2 ring-brand-100" />
          <p className="text-sm font-medium text-slate-800">{h.title || h.action?.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase())}</p>
          <p className="text-xs text-slate-500">{h.actor && `${h.actor} · `}{new Date(h.at).toLocaleString('en-GB')}</p>
          {h.remarks && <p className="mt-1 whitespace-pre-line rounded-lg bg-white/60 px-2 py-1 text-sm text-slate-600 ring-1 ring-slate-900/5">{h.remarks}</p>}
        </li>
      ))}
    </ol>
  );
}

// ── toasts ───────────────────────────────────────────────────────────────────
const ToastCtx = createContext(() => {});
export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const push = useCallback((message, tone = 'success') => {
    const id = Math.random();
    setItems((s) => [...s, { id, message, tone }]);
    setTimeout(() => setItems((s) => s.filter((t) => t.id !== id)), 4500);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed bottom-4 right-4 z-[60] flex w-80 flex-col gap-2">
        {items.map((t) => (
          <div key={t.id} className={cx('pointer-events-auto flex items-start gap-2 rounded-xl px-3 py-2.5 text-sm shadow-xl', t.tone === 'error' ? 'bg-red-600/90 text-white backdrop-blur-xl' : 'bg-slate-900/85 text-white backdrop-blur-xl ring-1 ring-white/10')}>
            {t.tone === 'error' ? <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> : <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />}
            <span>{t.message}</span>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);

// runs an async action with toast feedback
export function useAction() {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const run = useCallback(async (fn, success) => {
    setBusy(true);
    try { const r = await fn(); if (success) toast(success); return r; }
    catch (e) { toast(e.message || 'Something went wrong', 'error'); throw e; }
    finally { setBusy(false); }
  }, [toast]);
  return [run, busy];
}
