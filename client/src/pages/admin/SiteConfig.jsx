// System administrator: one place to change the public portal's branding, texts and pictures.
// The form is generated from SITE_SCHEMA (lib/site.jsx); each field is stored as a `site.<key>`
// system setting. Empty fields fall back to the built-in default.
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CalendarClock, ExternalLink, FileText, ImagePlus, Link2, ListTree, Megaphone, RotateCcw, Save, Stamp, Trash2, Users, Workflow } from 'lucide-react';
import { api, publicImage } from '../../lib/api';
import { useApi } from '../../lib/hooks';
import CoverImage from '../../components/CoverImage';
import { SITE_SCHEMA, SITE_FIELDS, SITE_DEFAULTS, useSite } from '../../lib/site';
import { Button, Card, ErrorBox, FilePicker, Input, Notice, PageHeader, Spinner, Textarea, cx, useAction } from '../../components/ui';

const RELATED = [
  ['/app/admin/cms', 'Website pages & announcements', 'Aim & scope, submissions guide, contact, foreword, news', Megaphone],
  ['/app/admin/cms?tab=team', 'Editorial team', 'Editor-in-Chief, board and advisors on the public page', Users],
  ['/app/admin/masters', 'Masters', 'Categories, sections, important links, citation styles…', ListTree],
  ['/app/admin/tat', 'TAT, holidays & settings', 'Turnaround times, holidays, submission window', CalendarClock],
  ['/app/admin/workflows', 'Workflows', 'States, transitions and who can act', Workflow],
  ['/app/admin/endorsement', 'Endorsement letter', 'Letter template, logos and signature', Stamp],
  ['/app/publish/volumes', 'Volumes & issue covers', 'Issue cover pictures shown in the archive', FileText],
];

function ImageSetting({ field, value, onChange }) {
  const [run, busy] = useAction();
  const upload = (files) => {
    const f = files[0];
    if (!f) return;
    const fd = new FormData();
    fd.append('image', f);
    run(() => api.upload('/site-config/image', fd), 'Picture uploaded – press Save to publish it').then((r) => onChange(r.file));
  };
  const src = publicImage(value || null);
  return (
    <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-start">
      <FilePicker label={field.label} accept=".png,.jpg,.jpeg,.webp" hint={field.hint} onFiles={upload} disabled={busy} />
      <div className="flex flex-col items-center gap-2 sm:pt-6">
        <div className={cx('flex items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-50 text-slate-400', field.aspect === 'portrait' ? 'h-32 w-[92px]' : field.aspect === 'wide' ? 'h-16 w-72 max-w-full' : 'h-20 w-20')}>
          {src ? (field.aspect === 'portrait' ? <CoverImage src={src} alt={`${field.label} preview`} /> : <img src={src} alt={`${field.label} preview`} className="h-full w-full object-contain" />) : <ImagePlus className="h-6 w-6" />}
        </div>
        {value && <Button size="sm" variant="ghost" icon={Trash2} onClick={() => onChange('')}>Remove</Button>}
      </div>
    </div>
  );
}

// small live preview of the hero book with the chosen picture / texts
function BookPreview({ v }) {
  const cover = publicImage(v.bookCoverImage || null);
  return (
    <div data-keep-light className="flex justify-center rounded-2xl bg-[#07111f] p-6 [perspective:900px]">
      <div className="relative h-[174px] w-[126px] overflow-hidden rounded-r-lg rounded-l-sm shadow-[0_20px_40px_-12px_rgba(0,0,0,0.8),0_0_40px_-8px_rgba(90,160,255,0.55)] ring-1 ring-white/30 [transform:rotateY(-22deg)_rotateX(6deg)]">
        {cover ? <CoverImage src={cover} alt="Book cover preview" /> : (
          <div className="flex h-full flex-col justify-between bg-[linear-gradient(155deg,#3b8ad0_0%,#1f4e79_45%,#12304f_100%)] p-3 text-white">
            <div>
              <p className="text-[7px] font-semibold uppercase tracking-[0.2em] text-[#f5b041]">{v.bookTitleSmall || SITE_DEFAULTS.bookTitleSmall}</p>
              <p className="mt-0.5 text-sm font-bold leading-tight">{v.bookTitle || SITE_DEFAULTS.bookTitle}</p>
              <div className="mt-1.5 h-0.5 w-6 rounded bg-[#f5b041]" />
            </div>
            <p className="text-[8px] text-white/70">ISSN {v.issn || SITE_DEFAULTS.issn}</p>
          </div>
        )}
        <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(115deg,rgba(255,255,255,0.28)_0%,transparent_35%)]" />
      </div>
    </div>
  );
}

export default function SiteConfig() {
  const { data, loading, error, reload } = useApi('/site-config');
  const site = useSite();
  const [form, setForm] = useState(null);
  const [run, saving] = useAction();
  useEffect(() => { if (data) setForm(Object.fromEntries(SITE_FIELDS.map((f) => [f.key, data[f.key] ?? '']))); }, [data]);
  const changed = useMemo(() => (form && data ? SITE_FIELDS.filter((f) => (form[f.key] || '') !== (data[f.key] || '')).map((f) => f.key) : []), [form, data]);
  if (loading || !form) return error ? <ErrorBox error={error} /> : <Spinner />;

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const save = () => run(
    () => api.put('/site-config', { values: Object.fromEntries(changed.map((k) => [k, form[k] || null])) }),
    'Site configuration saved – the public portal is updated',
  ).then(() => { reload(); site.reload(); });

  return (
    <div className="space-y-5 pb-20">
      <PageHeader title="Site configuration" subtitle="Branding, texts and pictures of the public portal – all in one place"
        actions={<a href="/" target="_blank" rel="noreferrer" className="glass inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:text-brand-700"><ExternalLink className="h-4 w-4" />View portal</a>} />
      <Notice>Leave a field empty to use the default shown in grey. Changes are published as soon as you press <strong>Save</strong>, and every change is recorded in the audit trail.</Notice>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 space-y-5">
          {SITE_SCHEMA.map((g) => (
            <Card key={g.group} title={g.group}>
              <p className="-mt-1 mb-4 text-sm text-slate-500">{g.description}</p>
              <div className="space-y-4">
                {g.fields.map((f) => {
                  const dirty = changed.includes(f.key);
                  const reset = form[f.key] && f.type !== 'image' && (
                    <button type="button" onClick={() => set(f.key, '')} className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-brand-700"><RotateCcw className="h-3 w-3" />Use default</button>
                  );
                  return (
                    <div key={f.key} className={cx('rounded-xl border-l-4 pl-3 transition', dirty ? 'border-saffron-400' : 'border-transparent')}>
                      {f.type === 'image' ? <ImageSetting field={f} value={form[f.key]} onChange={(v) => set(f.key, v)} />
                        : f.type === 'textarea' ? <Textarea label={f.label} hint={f.hint} rows={3} value={form[f.key]} placeholder={f.def} onChange={(e) => set(f.key, e.target.value)} />
                          : <Input label={f.label} hint={f.hint} value={form[f.key]} placeholder={f.def} onChange={(e) => set(f.key, e.target.value)} />}
                      {reset && <div className="mt-1">{reset}</div>}
                    </div>
                  );
                })}
              </div>
            </Card>
          ))}
        </div>

        <aside className="space-y-5 xl:sticky xl:top-4 xl:self-start">
          <Card title="Home page book – preview">
            <BookPreview v={form} />
            <p className="mt-3 text-xs text-slate-500">{form.bookCoverImage ? 'Your uploaded picture is used as the cover.' : 'No picture uploaded: the current issue’s cover is used, or this designed cover if the issue has none.'}</p>
          </Card>
          <Card title="Other configuration">
            <ul className="-my-2 divide-y divide-slate-200/60">
              {RELATED.map(([to, label, text, Icon]) => (
                <li key={to}>
                  <Link to={to} className="group flex items-start gap-3 py-2.5">
                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700"><Icon className="h-4 w-4" /></span>
                    <span className="min-w-0 flex-1"><span className="block text-sm font-medium text-slate-800 group-hover:text-brand-700">{label}</span><span className="block text-xs text-slate-500">{text}</span></span>
                    <ArrowRight className="mt-1 h-4 w-4 text-slate-300 group-hover:text-brand-600" />
                  </Link>
                </li>
              ))}
            </ul>
            <p className="mt-3 flex items-center gap-1.5 text-xs text-slate-500"><Link2 className="h-3.5 w-3.5" />Important links in the portal sidebar are managed under Masters.</p>
          </Card>
        </aside>
      </div>

      {/* sticky save bar */}
      <div className="glass-strong fixed inset-x-4 bottom-4 z-20 mx-auto flex max-w-3xl items-center justify-between gap-3 rounded-2xl px-4 py-3 shadow-xl">
        <p className="text-sm text-slate-600">{changed.length ? `${changed.length} unsaved change${changed.length > 1 ? 's' : ''}` : 'All changes saved'}</p>
        <div className="flex gap-2">
          {changed.length > 0 && <Button variant="secondary" onClick={() => setForm(Object.fromEntries(SITE_FIELDS.map((f) => [f.key, data[f.key] ?? ''])))}>Discard</Button>}
          <Button icon={Save} loading={saving} disabled={!changed.length} onClick={save}>Save</Button>
        </div>
      </div>
    </div>
  );
}
