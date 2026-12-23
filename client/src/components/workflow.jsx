/* Domain components shared across modules: workflow action bar, identity block, charts, due-date chip. */
import { useRef, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, Label, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Clock, Download, Search } from 'lucide-react';
import { api, session } from '../lib/api';
import { daysLeft, fmtDate } from '../lib/format';
import { Badge, Button, Checkbox, Grid, Input, Modal, Notice, PhoneInput, Select, Textarea, YesNo, cx, useAction } from './ui';
import { useMaster } from '../lib/hooks';

/**
 * Renders the transitions the API says the current user may perform.
 * `extraFields(action, data, setData)` lets a page add action-specific inputs
 * (e.g. reviewer assignment); `validate(action, data)` returns an error string or null.
 */
export function WorkflowActions({ actions = [], onRun, extraFields, validate, title = 'Actions' }) {
  const [current, setCurrent] = useState(null);
  const [remarks, setRemarks] = useState('');
  const [data, setData] = useState({});
  const [err, setErr] = useState(null);
  const [run, busy] = useAction();
  if (!actions.length) return null;
  const tone = (a) => (/REJECT|WITHDRAW|DECLINE|NOT_ENDORSE/.test(a.action) ? 'danger' : /ACCEPT|ENDORSE|APPROVE|SUBMIT|PUBLISH|CONFIRM|COMPLETE|FORWARD|SEND_FINAL|RESUBMIT/.test(a.action) ? 'success' : 'secondary');
  const open = (a) => { setCurrent(a); setRemarks(''); setData({}); setErr(null); };
  const submit = async () => {
    if (current.requiresRemarks && !remarks.trim()) { setErr('Remarks are required for this action'); return; }
    const v = validate?.(current, data);
    if (v) { setErr(v); return; }
    await run(() => onRun(current.action, { remarks, data }), `${current.label} – done`);
    setCurrent(null);
  };
  return (
    <div className="glass rounded-2xl bg-gradient-to-br from-brand-50/70 to-white/40 p-4">
      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-brand-700">{title}</p>
      <div className="flex flex-wrap gap-2">
        {actions.map((a) => (
          <Button key={a.action} variant={tone(a)} size="sm" disabled={a.disabled} title={a.disabledReason} onClick={() => open(a)}>{a.label}</Button>
        ))}
      </div>
      {actions.some((a) => a.disabled) && <p className="mt-2 text-xs text-red-600">{actions.find((a) => a.disabled)?.disabledReason}</p>}
      <Modal open={!!current} title={current?.label} onClose={() => setCurrent(null)} size={extraFields?.(current || {}, data, setData) ? 'lg' : 'md'}
        footer={<><Button variant="secondary" onClick={() => setCurrent(null)}>Cancel</Button><Button variant={current ? tone(current) : 'primary'} loading={busy} onClick={submit}>Confirm</Button></>}>
        <div className="space-y-4">
          {current && extraFields?.(current, data, setData)}
          <Textarea label={current?.requiresRemarks ? 'Remarks' : 'Remarks (optional)'} required={current?.requiresRemarks} value={remarks} onChange={(e) => setRemarks(e.target.value)} rows={3} />
          {err && <Notice tone="red">{err}</Notice>}
        </div>
      </Modal>
    </div>
  );
}

export function DueChip({ dueAt, done }) {
  if (!dueAt || done) return null;
  const d = daysLeft(dueAt);
  const tone = d < 0 ? 'red' : d <= 1 ? 'amber' : 'gray';
  return <Badge tone={tone}><Clock className="mr-1 h-3 w-3" />{d < 0 ? `Overdue ${-d}d` : d === 0 ? 'Due today' : `Due ${fmtDate(dueAt)}`}</Badge>;
}

/**
 * Identity block used by registration, manuscript upload, proposals & abstracts.
 * value: { isBhutanese, cid, name, firstName, middleName, lastName, country, agency, division, designation,
 *          academicQualification, email, alternativeEmail, contactCountryCode, contactNumber, affiliation, orcid, lockedFields }
 * Bhutanese → CID lookup through DCRC/ZESt (fields become read-only); otherwise manual entry.
 */
export function IdentityFields({ value, onChange, showOrcid, showAltEmail, splitName, lockBhutanese = true, requireAffiliation = true, disabled, allowManualCid }) {
  const v = value || {};
  const set = (patch) => onChange({ ...v, ...patch });
  const countries = useMaster('COUNTRY');
  const [run, busy] = useAction();
  const locked = new Set(v.lockedFields || []);
  const ro = (f) => disabled || (lockBhutanese && locked.has(f));
  const lookup = async () => {
    const r = await run(() => api.get(`/auth/lookup/cid/${v.cid}`));
    if (!r?.found) { set({ lockedFields: [], name: '', cidNotFound: true, manualIdentity: false }); throw Object.assign(new Error('CID not found'), {}); }
    set({ cidNotFound: false, manualIdentity: false, name: r.citizen.name, country: 'Bhutan', ...(r.employee ? { agency: r.employee.agency, division: r.employee.division, designation: r.employee.designation, academicQualification: r.employee.academicQualification } : {}), lockedFields: r.lockedFields, identitySource: r.employee ? 'ZEST' : 'DCRC' });
  };
  return (
    <div className="space-y-4">
      {showOrcid && (
        <Input label="ORCID iD" value={v.orcid || ''} onChange={(e) => set({ orcid: e.target.value })} placeholder="0000-0000-0000-0000" disabled={disabled}
          hint={<>Optional. Register free at <a href="https://orcid.org/" target="_blank" rel="noreferrer" className="text-brand-600 underline">orcid.org</a> – ORCID gives you international recognition and helps journals identify you correctly.</>} />
      )}
      <YesNo label="Are you Bhutanese?" required value={v.isBhutanese} disabled={disabled} onChange={(b) => onChange({ email: v.email, contactCountryCode: b ? '+975' : v.contactCountryCode, contactNumber: v.contactNumber, orcid: v.orcid, isBhutanese: b, lockedFields: [] })} />
      {v.isBhutanese === true && (
        <Grid cols={2}>
          <div className="flex items-end gap-2">
            <Input label="CID" required className="flex-1" inputMode="numeric" maxLength={11} value={v.cid || ''} disabled={disabled || locked.has('cid')} onChange={(e) => set({ cid: e.target.value.replace(/\D/g, ''), lockedFields: [], cidNotFound: false, manualIdentity: false })} />
            {!locked.has('cid') && !disabled && (session.token || session.guestToken) && <Button variant="secondary" icon={Search} loading={busy} disabled={(v.cid || '').length !== 11} onClick={() => lookup().catch(() => {})}>Fetch</Button>}
          </div>
          {v.cidNotFound && (
            <div className="sm:col-span-2 space-y-2">
              <Notice tone="amber">This CID was not found in DCRC.{allowManualCid ? ' If you have checked the CID card, you can enter the name yourself. The user will be marked as not DCRC-verified.' : ' Check the number and try again.'}</Notice>
              {allowManualCid && <Checkbox label="Enter the name manually (not DCRC-verified)" checked={!!v.manualIdentity} disabled={disabled} onChange={(e) => set({ manualIdentity: e.target.checked, identitySource: e.target.checked ? 'MANUAL' : undefined })} />}
            </div>
          )}
          <Input label="Name" required value={v.name || ''} readOnly={ro('name') || (allowManualCid && v.cidNotFound && !v.manualIdentity)} onChange={(e) => set({ name: e.target.value })} hint={locked.has('name') ? 'Retrieved from DCRC/NDI' : v.manualIdentity ? 'Entered manually – as written on the CID card' : undefined} />
          <Input label="Country" required value={v.country || 'Bhutan'} readOnly />
          <Input label="Agency" required={requireAffiliation} value={v.agency || ''} readOnly={ro('agency')} onChange={(e) => set({ agency: e.target.value })} hint={locked.has('agency') ? 'Retrieved from ZESt' : undefined} />
          {v.division !== undefined && <Input label="Division" value={v.division || ''} readOnly={ro('division')} onChange={(e) => set({ division: e.target.value })} />}
          <Input label="Academic qualification" value={v.academicQualification || ''} readOnly={ro('academicQualification')} onChange={(e) => set({ academicQualification: e.target.value })} />
        </Grid>
      )}
      {v.isBhutanese === false && (
        <Grid cols={2}>
          {splitName ? (<>
            <Input label="First name" required value={v.firstName || ''} disabled={disabled} onChange={(e) => set({ firstName: e.target.value, name: [e.target.value, v.middleName, v.lastName].filter(Boolean).join(' ') })} />
            <Input label="Middle name" value={v.middleName || ''} disabled={disabled} onChange={(e) => set({ middleName: e.target.value, name: [v.firstName, e.target.value, v.lastName].filter(Boolean).join(' ') })} />
            <Input label="Last name" required value={v.lastName || ''} disabled={disabled} onChange={(e) => set({ lastName: e.target.value, name: [v.firstName, v.middleName, e.target.value].filter(Boolean).join(' ') })} />
          </>) : <Input label="Name" required value={v.name || ''} disabled={disabled} onChange={(e) => set({ name: e.target.value })} />}
          <Select label="Country" required value={v.country || ''} disabled={disabled} onChange={(e) => set({ country: e.target.value })} options={countries.map((c) => ({ value: c.label, label: c.label }))} />
          <Input label="Affiliation" required={requireAffiliation} value={v.affiliation || ''} disabled={disabled} onChange={(e) => set({ affiliation: e.target.value })} />
        </Grid>
      )}
      {v.isBhutanese != null && (
        <Grid cols={2}>
          <Input label="Email" type="email" required value={v.email || ''} disabled={disabled || locked.has('email')} onChange={(e) => set({ email: e.target.value })} />
          {showAltEmail && <Input label="Alternative email" type="email" value={v.alternativeEmail || ''} disabled={disabled} onChange={(e) => set({ alternativeEmail: e.target.value })} />}
          <PhoneInput required code={v.contactCountryCode} number={v.contactNumber} onChange={({ code, number }) => set({ contactCountryCode: code, contactNumber: number })} />
        </Grid>
      )}
    </div>
  );
}

// ── charts (recharts) with PNG / SVG export (BR-7) & drill-down (BR-8) ─────
export const PALETTE = ['#2e75b6', '#e8912d', '#3a9d6a', '#c0504d', '#8064a2', '#4bacc6', '#9bbb59', '#f4b183'];

export function ChartView({ chart, height = 260, onDrill, exportName, onExport }) {
  const ref = useRef(null);
  const data = chart?.data || [];
  const keys = chart?.series || ['value'];
  const svgString = () => {
    const svg = ref.current?.querySelector('svg.recharts-surface');
    if (!svg) return null;
    const clone = svg.cloneNode(true);
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.setAttribute('style', 'background:#fff;font-family:sans-serif');
    return new XMLSerializer().serializeToString(clone);
  };
  const save = (format) => {
    const s = svgString();
    if (!s) return;
    const name = `${(exportName || chart.title || 'chart').replace(/[^\w]+/g, '-')}.${format}`;
    const dl = (url) => { const a = document.createElement('a'); a.href = url; a.download = name; a.click(); };
    if (format === 'svg') dl(URL.createObjectURL(new Blob([s], { type: 'image/svg+xml' })));
    else {
      const svg = ref.current.querySelector('svg.recharts-surface');
      const { width, height: h } = svg.getBoundingClientRect();
      const img = new Image();
      img.onload = () => { const c = document.createElement('canvas'); c.width = width * 2; c.height = h * 2; const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); ctx.scale(2, 2); ctx.drawImage(img, 0, 0); dl(c.toDataURL('image/png')); };
      img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(s)}`;
    }
    onExport?.(format, chart.title);
  };
  if (!data.length) return <div className="flex h-40 items-center justify-center rounded-xl border border-dashed border-slate-300/80 bg-white/30 text-sm text-slate-400">No data for the selected filters</div>;
  const click = (d) => d?.filter && onDrill?.(d.filter, d.name);
  const pieTotal = data.reduce((t, d) => t + (Number(d.value) || 0), 0);
  return (
    <div>
      <div ref={ref} style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          {chart.type === 'pie' ? (
            <PieChart>
              {/* numbers live in the centre (total) and the legend (name · count · %), never outside the ring,
                  so nothing can be clipped by the card edge */}
              <Pie data={data} dataKey="value" nameKey="name" outerRadius="80%" innerRadius="52%" paddingAngle={data.length > 1 ? 2 : 0} stroke={data.length > 1 ? '#fff' : 'none'} onClick={(d) => click(d?.payload || d)} cursor={onDrill ? 'pointer' : undefined}>
                {data.map((d, i) => <Cell key={d.name} fill={PALETTE[i % PALETTE.length]} />)}
                <Label position="center" content={({ viewBox }) => (
                  <text x={viewBox.cx} y={viewBox.cy} textAnchor="middle" dominantBaseline="central">
                    <tspan x={viewBox.cx} dy="-0.35em" className="fill-slate-900" style={{ fontSize: 20, fontWeight: 600 }}>{pieTotal.toLocaleString()}</tspan>
                    <tspan x={viewBox.cx} dy="1.5em" className="fill-slate-500" style={{ fontSize: 11 }}>total</tspan>
                  </text>
                )} />
              </Pie>
              <Tooltip formatter={(v, n) => [`${v} (${pieTotal ? Math.round((v / pieTotal) * 100) : 0}%)`, n]} />
              <Legend wrapperStyle={{ fontSize: 12 }} formatter={(name, entry) => {
                const v = entry?.payload?.value ?? 0;
                return <span className="text-slate-600">{name} · <strong className="text-slate-800">{v}</strong> ({pieTotal ? Math.round((v / pieTotal) * 100) : 0}%)</span>;
              }} />
            </PieChart>
          ) : (
            <BarChart data={data} margin={{ top: 8, right: 8, left: -12, bottom: 40 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="name" tick={{ fontSize: 11 }} interval={0} angle={data.length > 4 ? -25 : 0} textAnchor={data.length > 4 ? 'end' : 'middle'} height={data.length > 4 ? 60 : 30} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
              <Tooltip />{keys.length > 1 && <Legend wrapperStyle={{ fontSize: 12 }} />}
              {keys.map((k, i) => <Bar key={k} dataKey={k} stackId={chart.stacked ? 's' : undefined} fill={PALETTE[i % PALETTE.length]} radius={chart.stacked ? 0 : [3, 3, 0, 0]} onClick={click} cursor={onDrill ? 'pointer' : undefined} />)}
            </BarChart>
          )}
        </ResponsiveContainer>
      </div>
      <div className="mt-1 flex justify-end gap-1">
        {['png', 'svg'].map((f) => <button key={f} type="button" onClick={() => save(f)} className={cx('inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] text-slate-500 hover:bg-white/70')}><Download className="h-3 w-3" />{f.toUpperCase()}</button>)}
      </div>
    </div>
  );
}
