import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarPlus, Megaphone, Pencil } from 'lucide-react';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useApi, useMaster } from '../../lib/hooks';
import { fmtDate } from '../../lib/format';
import { Badge, Button, Card, Checkbox, Empty, ErrorBox, Grid, Input, Modal, Notice, PageHeader, Select, Spinner, Textarea, useAction } from '../../components/ui';

const MANAGERS = ['ABSTRACT_MANAGER', 'SYSTEM_ADMIN'];
const d = (v) => (v ? String(v).slice(0, 10) : '');
const blank = { eventTypeId: '', title: '', description: '', venue: '', eventFrom: '', eventTo: '', openDate: '', closeDate: '', screeningDeadline: '', reviewDeadline: '', validityYears: 3 };
const STATUS_LABEL = { SUBMITTED: 'Pending screening', COMMITTEE_REVIEW: 'Committee', CHAIR_ENDORSEMENT: 'Chair', ACCEPTED: 'Accepted', REJECTED: 'Rejected', DRAFT: 'Draft', WITHDRAWN: 'Withdrawn' };

function EventModal({ event, onClose, onSaved }) {
  const types = useMaster('EVENT_TYPE');
  const [f, setF] = useState(event ? { ...blank, ...Object.fromEntries(Object.entries(event).map(([k, v]) => [k, /Date|From|To|Deadline/.test(k) ? d(v) : v ?? ''])), eventTypeId: event.eventTypeId ?? '' } : blank);
  const [reason, setReason] = useState('');
  const [err, setErr] = useState(null);
  const [run, busy] = useAction();
  const set = (p) => setF((x) => ({ ...x, ...p }));
  const closeChanged = event?.isPublished && d(event.closeDate) !== f.closeDate;
  const save = async () => {
    setErr(null);
    if (!f.title || !f.description || !f.venue || !f.eventFrom || !f.eventTo || !f.openDate || !f.closeDate) return setErr('Event, title, dates, description and venue are required');
    if (f.eventTo < f.eventFrom) return setErr('Event "To" date must be after the "From" date');
    if (f.closeDate <= f.openDate) return setErr('Submission closing date must be after the opening date');
    if (closeChanged && !reason.trim()) return setErr('Give a reason for changing the deadline of a published call');
    const body = { ...f, validityYears: Number(f.validityYears) || 3, closeDate: event && d(event.closeDate) === f.closeDate ? event.closeDate : `${f.closeDate}T23:59:59`, reason };
    await run(() => (event ? api.put(`/events/${event.id}`, body) : api.post('/events', body)), event ? 'Call updated' : 'Call created');
    onSaved();
  };
  return (
    <Modal open onClose={onClose} size="lg" title={event ? `Edit ${event.code}` : 'New call for abstracts'}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={() => save().catch(() => {})}>Save</Button></>}>
      <div className="space-y-4">
        <Grid cols={2}>
          <Select label="Event" required value={f.eventTypeId} onChange={(e) => set({ eventTypeId: e.target.value })} options={types} />
          <Input label="Title" required value={f.title} onChange={(e) => set({ title: e.target.value })} />
        </Grid>
        <Textarea label="Description" required value={f.description} onChange={(e) => set({ description: e.target.value })} />
        <Input label="Venue" required value={f.venue} onChange={(e) => set({ venue: e.target.value })} />
        <Grid cols={2}>
          <Input label="Event from" type="date" required value={f.eventFrom} onChange={(e) => set({ eventFrom: e.target.value })} />
          <Input label="Event to" type="date" required value={f.eventTo} onChange={(e) => set({ eventTo: e.target.value })} />
          <Input label="Submissions open" type="date" required value={f.openDate} onChange={(e) => set({ openDate: e.target.value })} />
          <Input label="Submissions close" type="date" required value={f.closeDate} onChange={(e) => set({ closeDate: e.target.value })} />
          <Input label="Screening deadline" type="date" value={f.screeningDeadline} onChange={(e) => set({ screeningDeadline: e.target.value })} hint="Abstract Manager initial screening" />
          <Input label="Review deadline" type="date" value={f.reviewDeadline} onChange={(e) => set({ reviewDeadline: e.target.value })} hint="Committee review" />
          <Input label="Eligibility (years)" type="number" min={1} value={f.validityYears} onChange={(e) => set({ validityYears: e.target.value })} hint="Research completed earlier than this many years is not eligible" />
        </Grid>
        {closeChanged && <Textarea label="Reason for changing the deadline" required value={reason} onChange={(e) => setReason(e.target.value)} rows={2} hint="Recorded in the audit trail; registered users are notified of an extension" />}
        {err && <Notice tone="red">{err}</Notice>}
      </div>
    </Modal>
  );
}

export default function Events() {
  const { activeRole } = useAuth();
  const { data, error, loading, reload } = useApi('/events');
  const [editing, setEditing] = useState(null); // null | 'new' | event
  const [run, busy] = useAction();
  const manager = MANAGERS.includes(activeRole);
  const publish = (e) => {
    if (!window.confirm(`Publish the call "${e.title}"? All registered users will be notified and it will appear on the public portal.`)) return;
    run(async () => { await api.post(`/events/${e.id}/publish`); await reload(); }, 'Call published and users notified').catch(() => {});
  };
  const toggleAccepted = (e) => run(async () => { await api.post(`/events/${e.id}/publish-accepted`, { published: !e.acceptedListPublished }); await reload(); }, e.acceptedListPublished ? 'Accepted list unpublished' : 'Accepted list published').catch(() => {});

  return (
    <div>
      <PageHeader title="Calls for abstracts & events" subtitle="Set the complete timeline for each call; abstracts can only be submitted inside the submission window"
        actions={manager && <Button icon={CalendarPlus} onClick={() => setEditing('new')}>New call</Button>} />
      <ErrorBox error={error} />
      {loading && !data ? <Spinner /> : !data?.length ? <Empty title="No calls yet">{manager && 'Create a call for abstracts to get started.'}</Empty> : (
        <div className="grid gap-4 lg:grid-cols-2">
          {data.map((e) => {
            const counts = e.statusCounts || {};
            const now = new Date();
            const state = !e.isPublished ? ['Unpublished', 'gray'] : e.isOpen ? ['Open', 'green'] : new Date(e.openDate) > now ? ['Upcoming', 'blue'] : ['Closed', 'red'];
            return (
              <Card key={e.id} title={<span className="flex flex-wrap items-center gap-2">{e.title}<Badge tone={state[1]}>{state[0]}</Badge></span>}
                actions={manager && <>
                  <Button size="sm" variant="secondary" icon={Pencil} onClick={() => setEditing(e)}>Edit</Button>
                  {!e.isPublished && <Button size="sm" icon={Megaphone} loading={busy} onClick={() => publish(e)}>Publish call</Button>}
                </>}>
                <div className="space-y-3 text-sm">
                  <p className="text-xs text-slate-500">{e.code} · {e.venue}</p>
                  <p className="line-clamp-3 whitespace-pre-line text-slate-600">{e.description}</p>
                  <dl className="grid grid-cols-2 gap-2 text-xs">
                    <div><dt className="text-slate-500">Event</dt><dd>{fmtDate(e.eventFrom)} – {fmtDate(e.eventTo)}</dd></div>
                    <div><dt className="text-slate-500">Submission window</dt><dd>{fmtDate(e.openDate)} – {fmtDate(e.closeDate)}</dd></div>
                    <div><dt className="text-slate-500">Screening deadline</dt><dd>{fmtDate(e.screeningDeadline)}</dd></div>
                    <div><dt className="text-slate-500">Review deadline</dt><dd>{fmtDate(e.reviewDeadline)}</dd></div>
                  </dl>
                  {e.isOpen && <p className="text-xs font-medium text-emerald-700">{e.daysToClose} day(s) until closing</p>}
                  <div className="flex flex-wrap gap-1">
                    {Object.entries(counts).filter(([k]) => k !== 'DRAFT').map(([k, v]) => <Badge key={k}>{STATUS_LABEL[k] || k}: {v}</Badge>)}
                    {!Object.keys(counts).length && <span className="text-xs text-slate-400">No abstracts yet</span>}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
                    <Link to={`/app/abstracts?eventId=${e.id}`} className="text-sm text-brand-600 hover:underline">View abstracts →</Link>
                    {manager && e.isPublished && <Checkbox label="Accepted list published on portal" checked={e.acceptedListPublished} onChange={() => toggleAccepted(e)} />}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
      {editing && <EventModal event={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} />}
    </div>
  );
}
