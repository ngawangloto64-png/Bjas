import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Save, Send } from 'lucide-react';
import { api, download } from '../../lib/api';
import { useApi } from '../../lib/hooks';
import { fmtDateTime } from '../../lib/format';
import { Badge, Button, Card, DL, ErrorBox, FileList, FilePicker, Modal, Notice, PageHeader, Section, Spinner, Textarea, useAction } from '../../components/ui';
import { DueChip } from '../../components/workflow';
import { REVIEW_SECTIONS } from './ManuscriptDetail';

const RECS = [['ACCEPT', 'Accept', 'success'], ['MAJOR', 'Accept with major revision', 'secondary'], ['MINOR', 'Accept with minor revision', 'secondary'], ['REJECT', 'Reject', 'danger']];

export default function ReviewWorkspace() {
  const { id } = useParams();
  const { data: r, error, loading, reload } = useApi(`/reviews/${id}`);
  const [comments, setComments] = useState({});
  const [rec, setRec] = useState('');
  const [savedAt, setSavedAt] = useState(null);
  const [confirm, setConfirm] = useState(false);
  const [run, busy] = useAction();
  const dirty = useRef(false);

  useEffect(() => { if (r) { setComments(r.comments || {}); setRec(r.recommendation || ''); } }, [r]);
  const readOnly = r?.status !== 'ASSIGNED';

  // autosave every 30s when there are unsaved changes
  useEffect(() => {
    if (readOnly) return undefined;
    const t = setInterval(() => {
      if (!dirty.current) return;
      dirty.current = false;
      api.put(`/reviews/${id}`, { comments, recommendation: rec || null }).then((x) => setSavedAt(x.savedAt)).catch(() => {});
    }, 30000);
    return () => clearInterval(t);
  }, [id, comments, rec, readOnly]);

  if (loading && !r) return <Spinner />;
  if (error) return <ErrorBox error={error} />;
  if (!r) return null;
  const blinded = r.files.filter((f) => f.purpose === 'BLINDED_FOR_REVIEW');
  const mine = r.files.filter((f) => f.purpose === 'REVIEWED' && f.round === r.round);
  const dl = (f) => run(() => download(`/manuscripts/${r.manuscript.id}/files/${f.id}/download`, f.originalName)).catch(() => {});
  const setC = (k, v) => { dirty.current = true; setComments((c) => ({ ...c, [k]: v })); };
  const save = () => run(() => api.put(`/reviews/${id}`, { comments, recommendation: rec || null }), 'Draft saved').then((x) => { dirty.current = false; setSavedAt(x.savedAt); }).catch(() => {});
  const upload = async (files) => {
    if (!files.length) return;
    const f = new FormData();
    files.forEach((x) => f.append('files', x));
    f.append('purpose', 'REVIEWED');
    await run(() => api.upload(`/manuscripts/${r.manuscript.id}/files`, f), 'Reviewed manuscript uploaded');
    reload();
  };
  const submit = () => run(() => api.post(`/reviews/${id}/submit`, { comments, recommendation: rec }), 'Review submitted – thank you!').then(() => { setConfirm(false); reload(); }).catch(() => {});

  return (
    <div className="space-y-5">
      <PageHeader
        back="/app/reviews"
        title={r.manuscript.title}
        subtitle={<span className="flex flex-wrap items-center gap-2"><span className="font-mono">{r.manuscript.code}</span><Badge>{r.alias}</Badge><Badge>Round {r.round}</Badge>{readOnly ? <Badge tone="green">Submitted {fmtDateTime(r.submittedAt)}</Badge> : <DueChip dueAt={r.dueAt} />}</span>}
      />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card title="Manuscript">
            <div className="space-y-3">
              <DL items={[['Section', r.manuscript.section], ['Category', r.manuscript.categories?.join(', ')], ['Keywords', r.manuscript.keywords?.join(', ')]]} />
              {r.manuscript.abstract && <Section title="Abstract"><p className="whitespace-pre-line text-sm">{r.manuscript.abstract}</p></Section>}
            </div>
          </Card>
          <Card title="Your review" actions={!readOnly && <span className="text-xs text-slate-400">{savedAt ? `Saved ${fmtDateTime(savedAt)}` : 'Autosaves every 30 s'}</span>}>
            <div className="space-y-4">
              {REVIEW_SECTIONS.map(([k, l]) => (
                <Textarea key={k} label={l} rows={k === 'generalComments' || k === 'overallWriteup' ? 4 : 2} value={comments[k] || ''} disabled={readOnly} onChange={(e) => setC(k, e.target.value)} placeholder={readOnly ? '' : 'Optional'} />
              ))}
              <div>
                <p className="mb-2 text-sm font-medium text-slate-700">Recommendation <span className="text-red-600">*</span></p>
                <div className="flex flex-wrap gap-2">
                  {RECS.map(([v, l]) => (
                    <button key={v} type="button" disabled={readOnly} onClick={() => { dirty.current = true; setRec(v); }}
                      className={`rounded-md border px-3 py-2 text-sm ${rec === v ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-300 bg-white hover:bg-white/70'} disabled:cursor-not-allowed`}>{l}</button>
                  ))}
                </div>
              </div>
            </div>
          </Card>
        </div>
        <div className="space-y-4">
          {r.eicRemarks && <Card title="Remarks from the Editor-in-Chief"><p className="whitespace-pre-line text-sm">{r.eicRemarks}</p></Card>}
          <Card title="Manuscript files"><FileList files={blinded.map((f) => ({ ...f, badge: `Round ${f.round}` }))} onDownload={dl} empty="No blinded manuscript yet" /></Card>
          <Card title="Reviewed manuscript">
            <div className="space-y-3">
              <FileList files={mine} onDownload={dl} empty="Not uploaded yet" />
              {!readOnly && <FilePicker label="Upload reviewed manuscript" required hint="Mandatory. Your name is removed from the document properties automatically." accept=".doc,.docx,.odt,.pdf" onFiles={(fs) => upload(fs).catch(() => {})} />}
            </div>
          </Card>
          {!!r.previousReviews?.length && (
            <Card title="Your previous rounds">
              {r.previousReviews.map((p) => (
                <div key={p.round} className="mb-3 text-sm"><p className="font-medium">Round {p.round} – {p.recommendation}</p>{REVIEW_SECTIONS.filter(([k]) => p.comments?.[k]).map(([k, l]) => <p key={k} className="text-xs text-slate-600"><b>{l}:</b> {p.comments[k]}</p>)}</div>
              ))}
            </Card>
          )}
          {r.authorResponses?.some((a) => a.responses?.length) && (
            <Card title="Author responses to your comments">
              {r.authorResponses.map((a) => a.responses.map((x, i) => (
                <div key={`${a.round}-${i}`} className="mb-3 border-l-2 border-brand-200 pl-2 text-sm"><p className="text-xs text-slate-500">Round {a.round} · {x.section}</p><p className="text-slate-600">“{x.comment}”</p><p className="font-medium">{x.response}</p></div>
              )))}
            </Card>
          )}
          {!readOnly && (
            <div className="flex flex-col gap-2">
              <Button variant="secondary" icon={Save} loading={busy} onClick={save}>Save draft</Button>
              <Button variant="success" icon={Send} disabled={!rec || !mine.length} onClick={() => setConfirm(true)}>Submit review</Button>
              {(!rec || !mine.length) && <Notice tone="amber">{!mine.length ? 'Upload the reviewed manuscript' : 'Select a recommendation'} to submit.</Notice>}
            </div>
          )}
        </div>
      </div>
      <Modal open={confirm} title="Submit review" onClose={() => setConfirm(false)} footer={<><Button variant="secondary" onClick={() => setConfirm(false)}>Cancel</Button><Button variant="success" loading={busy} onClick={submit}>Submit</Button></>}>
        <p className="text-sm">Submit your review with the recommendation <b>{RECS.find((x) => x[0] === rec)?.[1]}</b>? You will not be able to edit it afterwards.</p>
      </Modal>
    </div>
  );
}
