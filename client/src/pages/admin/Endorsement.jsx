import { useEffect, useState } from 'react';
import { api, publicImage } from '../../lib/api';
import { useApi } from '../../lib/hooks';
import { fmtDateTime } from '../../lib/format';
import { Badge, Button, Card, DL, ErrorBox, FilePicker, Grid, Input, Notice, PageHeader, Select, Spinner, Textarea, useAction } from '../../components/ui';

const IMAGES = [['borderImage', 'Paper border image'], ['leftLogo', 'Left logo'], ['rightLogo', 'Right logo'], ['signature', 'Authorised signature'], ['signatureSeal', 'Authorised signature seal']];

function ImageField({ name, label, current, file, onFile }) {
  const [preview, setPreview] = useState(null);
  useEffect(() => {
    if (!file) { setPreview(null); return undefined; }
    const u = URL.createObjectURL(file);
    setPreview(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  const src = preview || publicImage(current);
  return (
    <div className="space-y-2">
      <FilePicker label={label} accept=".png,.jpg,.jpeg,.webp" onFiles={(fs) => onFile(name, fs[0])} hint={current && !file ? 'Leave empty to keep the current image' : undefined} />
      {src && <div className="flex h-20 items-center justify-center rounded border border-slate-200 bg-slate-50 p-1"><img src={src} alt={label} className="max-h-full max-w-full object-contain" /></div>}
    </div>
  );
}

export default function Endorsement() {
  const { data, loading, error, reload } = useApi('/endorsement-templates');
  const active = data?.find((t) => t.isActive) || data?.[0];
  const [form, setForm] = useState(null);
  const [files, setFiles] = useState({});
  const [run, busy] = useAction();
  useEffect(() => {
    if (data) {
      setForm({ paperSize: active?.paperSize || 'A4', paperOrientation: active?.paperOrientation || 'portrait', title: active?.title || '', declarationStatement: active?.declarationStatement || '', signatoryName: active?.signatoryName || '', signatoryDesignation: active?.signatoryDesignation || '' });
      setFiles({});
    }
  }, [data]); // eslint-disable-line react-hooks/exhaustive-deps
  if (loading || !form) return <Spinner />;
  const set = (p) => setForm((f) => ({ ...f, ...p }));
  const save = () => {
    const fd = new FormData();
    Object.entries(form).forEach(([k, v]) => fd.append(k, v ?? ''));
    Object.entries(files).forEach(([k, f]) => f && fd.append(k, f));
    return run(() => api.upload('/endorsement-templates', fd), 'New template version published').then(reload);
  };
  const valid = form.title && form.declarationStatement && form.signatoryName;
  return (
    <div>
      <PageHeader title="Endorsement letter template" subtitle="Format of the endorsement letter generated when a research proposal is approved" />
      <ErrorBox error={error} />
      <div className="grid gap-4 xl:grid-cols-[1fr_22rem]">
        <Card title="Create a new template version" actions={<Button loading={busy} disabled={!valid} onClick={save}>Publish new version</Button>}>
          <div className="space-y-4">
            <Notice>Saving creates version {(data?.[0]?.version || 0) + 1}. Letters that have already been issued keep the template version they were generated with.</Notice>
            <Grid cols={2}>
              <Select label="Paper size" value={form.paperSize} placeholder={false} onChange={(e) => set({ paperSize: e.target.value })} options={['A4', 'LETTER', 'LEGAL'].map((v) => ({ value: v, label: v === 'A4' ? 'A4' : v[0] + v.slice(1).toLowerCase() }))} />
              <Select label="Orientation" value={form.paperOrientation} placeholder={false} onChange={(e) => set({ paperOrientation: e.target.value })} options={[{ value: 'portrait', label: 'Portrait' }, { value: 'landscape', label: 'Landscape' }]} />
            </Grid>
            <Input label="Endorsement title" required value={form.title} onChange={(e) => set({ title: e.target.value })} />
            <Textarea label="Declaration statement" required rows={5} value={form.declarationStatement} onChange={(e) => set({ declarationStatement: e.target.value })} />
            <Grid cols={2}>
              <Input label="Authorised signatory name" required value={form.signatoryName} onChange={(e) => set({ signatoryName: e.target.value })} />
              <Input label="Signatory designation" value={form.signatoryDesignation} onChange={(e) => set({ signatoryDesignation: e.target.value })} />
            </Grid>
            <Grid cols={3}>
              {IMAGES.map(([k, l]) => <ImageField key={k} name={k} label={l} current={active?.[k]} file={files[k]} onFile={(n, f) => setFiles((s) => ({ ...s, [n]: f }))} />)}
            </Grid>
          </div>
        </Card>
        <div className="space-y-4">
          {active && (
            <Card title={<span>Active template <Badge tone="green">v{active.version}</Badge></span>}>
              <DL items={[['Title', active.title], ['Paper', `${active.paperSize} · ${active.paperOrientation}`], ['Signatory', [active.signatoryName, active.signatoryDesignation].filter(Boolean).join(', ')], ['Created', fmtDateTime(active.createdAt)]]} />
            </Card>
          )}
          <Card title="Version history" bodyClass="p-0">
            <ul className="divide-y divide-slate-100">
              {(data || []).map((t) => (
                <li key={t.id} className="px-4 py-2.5 text-sm">
                  <div className="flex items-center justify-between"><span className="font-medium">Version {t.version}</span>{t.isActive ? <Badge tone="green">Active</Badge> : <Badge>Superseded</Badge>}</div>
                  <p className="text-xs text-slate-500">{t.title} · {fmtDateTime(t.createdAt)}</p>
                </li>
              ))}
              {!data?.length && <li className="px-4 py-4 text-sm text-slate-400">No template yet</li>}
            </ul>
          </Card>
        </div>
      </div>
    </div>
  );
}
