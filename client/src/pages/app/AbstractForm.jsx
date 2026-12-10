import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Plus, Save, Send, Trash2 } from 'lucide-react';
import { api, download } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useApi, useMaster } from '../../lib/hooks';
import { fmtDate } from '../../lib/format';
import { Button, Card, DL, ErrorBox, FileList, FilePicker, Grid, Input, MultiSelect, Notice, PageHeader, PhoneInput, Section, Select, Spinner, Textarea, useAction, useToast } from '../../components/ui';

const MAX_TITLE = 250;

export default function AbstractForm() {
  const { id } = useParams();
  const [sp] = useSearchParams();
  const nav = useNavigate();
  const toast = useToast();
  const { user } = useAuth();
  const { data: events, loading: evLoading } = useApi('/events');
  const cats = useMaster('CATEGORY');
  const codes = useMaster('COUNTRY_CODE');
  const [abs, setAbs] = useState(null);
  const [loadErr, setLoadErr] = useState(null);
  const [eventId, setEventId] = useState(sp.get('eventId') || '');
  const [form, setForm] = useState({
    title: '', body: '', categoryIds: [], yearOfPublication: new Date().getFullYear(), coAuthors: [],
    authorInfo: { name: user?.name || '', designation: user?.designation || '', agency: user?.agency || user?.affiliation || '', email: user?.email || '', contactCountryCode: user?.contactCountryCode || (user?.isBhutanese ? '+975' : ''), contactNumber: user?.contactNumber || '' },
  });
  const [errors, setErrors] = useState([]);
  const [run, busy] = useAction();

  useEffect(() => {
    if (!id) return;
    api.get(`/abstracts/${id}`).then((a) => {
      setAbs(a);
      setEventId(String(a.eventId));
      setForm({ title: a.title, body: a.body || '', categoryIds: a.categoryIds || [], yearOfPublication: a.yearOfPublication, coAuthors: a.coAuthors || [], authorInfo: { ...a.authorInfo } });
    }).catch(setLoadErr);
  }, [id]);

  const event = (events || []).find((e) => String(e.id) === String(eventId));
  const openCalls = (events || []).filter((e) => e.isOpen);
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const setA = (patch) => setForm((f) => ({ ...f, authorInfo: { ...f.authorInfo, ...patch } }));
  const minYear = new Date().getFullYear() - (event?.validityYears ?? 3);
  const editable = !abs || (abs.access === 'owner' && abs.status === 'DRAFT');

  const validate = () => {
    const e = [];
    if (!event) e.push('Select an open call');
    else if (!event.isOpen) e.push('The submission window for this call is not open');
    if (!form.title.trim()) e.push('Title is required');
    if (form.title.length > MAX_TITLE) e.push(`Title must not exceed ${MAX_TITLE} characters`);
    if (!form.categoryIds.length) e.push('Select at least one category');
    if (!form.yearOfPublication) e.push('Year is required');
    else if (form.yearOfPublication < minYear) e.push(`Research completed before ${minYear} is not eligible for this call`);
    const a = form.authorInfo;
    if (!a.name || !a.designation || !a.agency || !a.email || !a.contactNumber) e.push('Complete the author details (name, designation, agency, email, contact)');
    form.coAuthors.forEach((c, i) => { if (!c.email) e.push(`Co-author #${i + 1}: email is required`); });
    if (!form.body.trim() && !abs?.fileName) e.push('Provide the abstract text or upload the abstract file');
    return e;
  };

  const save = async () => {
    const body = { ...form, title: form.title.toUpperCase(), eventId: Number(eventId) };
    if (abs) { await api.put(`/abstracts/${abs.id}`, body); const a = await api.get(`/abstracts/${abs.id}`); setAbs(a); return a; }
    if (!event?.isOpen) throw new Error('Abstracts can only be submitted against an open call within its submission window');
    const r = await api.post('/abstracts', body);
    const a = await api.get(`/abstracts/${r.id}`);
    setAbs(a);
    window.history.replaceState(null, '', `/app/abstracts/${r.id}/edit`);
    toast(`Draft saved – Abstract ID ${r.code}`);
    return a;
  };
  const uploadFile = (fl) => run(async () => {
    const a = abs || (await save());
    const fd = new FormData();
    fd.append('file', fl[0]);
    await api.upload(`/abstracts/${a.id}/file`, fd);
    setAbs(await api.get(`/abstracts/${a.id}`));
  }, 'File uploaded').catch(() => {});
  const submit = async () => {
    const e = validate();
    setErrors(e);
    if (e.length) { window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    try {
      await run(async () => {
        const a = await save();
        await api.post(`/abstracts/${a.id}/actions/SUBMIT`, {});
        nav(`/app/abstracts/${a.id}`);
      }, 'Abstract submitted – the Abstract Manager has been notified');
    } catch { /* toast shown */ }
  };

  if (loadErr) return <ErrorBox error={loadErr} />;
  if (evLoading || (id && !abs)) return <Spinner />;

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader back="/app/abstracts" title={abs ? `Abstract ${abs.code}` : 'Submit an abstract'} subtitle="The Abstract ID is generated when the draft is first saved" />
      {!editable && <Notice tone="amber">This abstract has been submitted and can no longer be edited.</Notice>}
      {errors.length > 0 && (
        <div className="mb-4 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <ul className="list-disc space-y-0.5 pl-5">{errors.map((e) => <li key={e}>{e}</li>)}</ul>
        </div>
      )}
      <fieldset disabled={!editable} className="space-y-4">
        <Card>
          <div className="space-y-6">
            <Section title="Call / event">
              {abs ? <Input label="Call / event" value={abs.event?.title || ''} readOnly /> : (
                openCalls.length ? <Select label="Call / event" required value={eventId} onChange={(e) => setEventId(e.target.value)} options={openCalls.map((e) => ({ value: e.id, label: e.title }))} />
                  : <Notice tone="amber">There are no open calls for abstracts at the moment.</Notice>
              )}
              {event && (
                <div className="rounded-md bg-slate-50 p-3">
                  <DL items={[['Venue', event.venue], ['Event dates', `${fmtDate(event.eventFrom)} – ${fmtDate(event.eventTo)}`], ['Submission window', `${fmtDate(event.openDate)} – ${fmtDate(event.closeDate)}`], ['Eligibility', `Research completed in ${minYear} or later`]]} />
                  {!event.isOpen && <p className="mt-2 text-sm font-medium text-red-600">The submission window for this call is closed.</p>}
                  {event.description && <p className="mt-2 whitespace-pre-line text-sm text-slate-600">{event.description}</p>}
                </div>
              )}
            </Section>
            <Section title="Author">
              <Grid cols={2}>
                <Input label="Name" required value={form.authorInfo.name || ''} onChange={(e) => setA({ name: e.target.value })} hint="From your profile / NDI" />
                <Input label="Designation" required value={form.authorInfo.designation || ''} onChange={(e) => setA({ designation: e.target.value })} />
                <Input label="Agency / affiliation" required value={form.authorInfo.agency || ''} onChange={(e) => setA({ agency: e.target.value })} />
                <Input label="Email" type="email" required value={form.authorInfo.email || ''} onChange={(e) => setA({ email: e.target.value })} />
                <PhoneInput required codes={codes.length ? codes.map((c) => c.label) : undefined} code={form.authorInfo.contactCountryCode} number={form.authorInfo.contactNumber} onChange={({ code, number }) => setA({ contactCountryCode: code, contactNumber: number })} />
              </Grid>
            </Section>
            <Section title="Co-authors">
              {form.coAuthors.map((c, i) => (
                <div key={i} className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
                  <Input label="Name" value={c.name || ''} onChange={(e) => set({ coAuthors: form.coAuthors.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} />
                  <Input label="Email" type="email" required value={c.email || ''} onChange={(e) => set({ coAuthors: form.coAuthors.map((x, j) => (j === i ? { ...x, email: e.target.value } : x)) })} />
                  <Button variant="ghost" icon={Trash2} onClick={() => set({ coAuthors: form.coAuthors.filter((_, j) => j !== i) })} aria-label="Remove co-author" />
                </div>
              ))}
              <Button size="sm" variant="secondary" icon={Plus} onClick={() => set({ coAuthors: [...form.coAuthors, { name: '', email: '' }] })}>Add co-author</Button>
            </Section>
            <Section title="Abstract">
              <Input label="Abstract title" required value={form.title} maxLength={MAX_TITLE} onChange={(e) => set({ title: e.target.value.toUpperCase() })} hint={`Presented in upper case · ${form.title.length}/${MAX_TITLE} characters`} />
              <Grid cols={2}>
                <MultiSelect label="Category" required options={cats} value={form.categoryIds} onChange={(v) => set({ categoryIds: v })} hint="More than one category may be selected" />
                <Input label="Year of publication / completion" type="number" required value={form.yearOfPublication} onChange={(e) => set({ yearOfPublication: Number(e.target.value) })}
                  error={form.yearOfPublication && form.yearOfPublication < minYear ? `Research completed before ${minYear} is not eligible` : undefined} />
              </Grid>
              <Textarea label="Abstract text" rows={8} value={form.body} onChange={(e) => set({ body: e.target.value })} hint="Provide the abstract text and/or upload it as a file" />
              <FilePicker label="Abstract file" accept=".doc,.docx,.pdf" onFiles={uploadFile} disabled={!editable || busy || (!abs && !event?.isOpen)} hint="Word or PDF, up to 10 MB" />
              {abs?.fileName && <FileList files={[{ id: 'f', originalName: abs.fileName }]} onDownload={() => download(`/abstracts/${abs.id}/file`, abs.fileName).catch((e) => toast(e.message, 'error'))} />}
            </Section>
          </div>
        </Card>
      </fieldset>
      {editable && (
        <div className="sticky bottom-0 z-10 mt-4 flex justify-end gap-2 border-t border-slate-200 bg-slate-50/95 py-3">
          <Button variant="secondary" icon={Save} loading={busy} disabled={!event} onClick={() => run(save, abs ? 'Draft saved' : null).catch(() => {})}>Save as draft</Button>
          <Button variant="success" icon={Send} loading={busy} disabled={!event?.isOpen} onClick={submit}>Submit abstract</Button>
        </div>
      )}
    </div>
  );
}
