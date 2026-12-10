import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { useApi, useMaster } from '../../lib/hooks';
import { fmtDateTime } from '../../lib/format';
import { Badge, Button, Card, DL, ErrorBox, Modal, MultiSelect, Notice, PageHeader, Spinner, Table, Tabs, Textarea, useAction } from '../../components/ui';

const STATUS_TONE = { PENDING: 'amber', APPROVED: 'green', REJECTED: 'red' };

function RequestModal({ request, onClose, onDone }) {
  const cats = useMaster('CATEGORY');
  const [spec, setSpec] = useState([]);
  const [remarks, setRemarks] = useState('');
  const [err, setErr] = useState(null);
  const [run, busy] = useAction();
  useEffect(() => { if (request) { setSpec((request.data?.specialisationIds || []).map(Number)); setRemarks(''); setErr(null); } }, [request]);
  if (!request) return null;
  const d = request.data || {};
  const pending = request.status === 'PENDING';
  const decide = async (approve) => {
    setErr(null);
    if (!approve && !remarks.trim()) return setErr('Provide remarks when rejecting a request');
    if (approve && request.requestedRole === 'REVIEWER' && !spec.length) return setErr('Select at least one area of specialisation');
    await run(() => api.post(`/users/registration-requests/${request.id}/decide`, { approve, remarks, specialisationIds: spec }), approve ? 'Request approved – account created' : 'Request rejected')
      .then(() => { onDone(); onClose(); }).catch((e) => setErr(e.message));
  };
  const specLabels = (d.specialisationIds || []).map((id) => cats.find((c) => c.id === Number(id))?.label).filter(Boolean).join(', ');
  return (
    <Modal open onClose={onClose} title={`${request.requestedRole === 'REVIEWER' ? 'Reviewer' : 'Author'} registration request`} size="lg"
      footer={pending ? (<>
        <Button variant="secondary" onClick={onClose}>Close</Button>
        <Button variant="danger" loading={busy} onClick={() => decide(false)}>Reject</Button>
        <Button variant="success" loading={busy} onClick={() => decide(true)}>Approve & create account</Button>
      </>) : <Button variant="secondary" onClick={onClose}>Close</Button>}>
      <div className="space-y-5">
        <DL items={[
          ['Name', d.name || [d.firstName, d.middleName, d.lastName].filter(Boolean).join(' ')],
          ['Email', request.email],
          ['Bhutanese', d.isBhutanese ? 'Yes' : 'No'],
          d.isBhutanese && ['CID', request.cid],
          ['Country', d.country],
          ['Agency / affiliation', d.agency || d.affiliation],
          d.designation && ['Designation', d.designation],
          d.academicQualification && ['Academic qualification', d.academicQualification],
          ['Contact', [d.contactCountryCode, d.contactNumber].filter(Boolean).join(' ')],
          d.orcid && ['ORCID', d.orcid],
          specLabels && ['Requested specialisations', specLabels],
          ['Submitted', fmtDateTime(request.createdAt)],
          !pending && ['Decision', <Badge key="s" tone={STATUS_TONE[request.status]}>{request.status}</Badge>],
          request.remarks && ['Remarks', request.remarks],
        ]} />
        {d.isBhutanese && <Notice>Identity details were validated against DCRC/ZESt when the request was submitted.</Notice>}
        {pending && (<>
          {request.requestedRole === 'REVIEWER' && <MultiSelect label="Areas of specialisation" required options={cats} value={spec} onChange={setSpec} hint="Adjust if necessary before approving" />}
          <Textarea label="Remarks" hint="Required when rejecting; emailed to the applicant" value={remarks} onChange={(e) => setRemarks(e.target.value)} rows={3} />
        </>)}
        {err && <Notice tone="red">{err}</Notice>}
      </div>
    </Modal>
  );
}

export default function RegistrationRequests() {
  const [status, setStatus] = useState('PENDING');
  const { data, loading, error, reload } = useApi('/users/registration-requests', { status });
  const [open, setOpen] = useState(null);
  const columns = [
    { key: 'name', label: 'Applicant', render: (r) => <div><p className="font-medium">{r.data?.name || [r.data?.firstName, r.data?.lastName].filter(Boolean).join(' ')}</p><p className="text-xs text-slate-500">{r.email}</p></div> },
    { key: 'requestedRole', label: 'Requested role', render: (r) => <Badge tone="blue">{r.requestedRole === 'REVIEWER' ? 'Reviewer' : 'Author'}</Badge> },
    { key: 'origin', label: 'Bhutanese', render: (r) => (r.data?.isBhutanese ? 'Yes' : 'No') },
    { key: 'affiliation', label: 'Agency / affiliation', render: (r) => r.data?.agency || r.data?.affiliation || '—' },
    { key: 'createdAt', label: 'Received', render: (r) => fmtDateTime(r.createdAt) },
    { key: 'status', label: 'Status', render: (r) => <Badge tone={STATUS_TONE[r.status]}>{r.status}</Badge> },
  ];
  return (
    <div>
      <PageHeader title="Registration requests" subtitle="Verify reviewer and author registration requests. Approved requests create the user account and email login details." />
      <Tabs value={status} onChange={setStatus} tabs={[{ value: 'PENDING', label: 'Pending' }, { value: 'APPROVED', label: 'Approved' }, { value: 'REJECTED', label: 'Rejected' }]} />
      <Card bodyClass="p-0">
        <ErrorBox error={error} />
        {loading && !data ? <Spinner /> : <Table columns={columns} rows={data || []} onRowClick={setOpen} empty="No requests" />}
      </Card>
      {open && <RequestModal request={open} onClose={() => setOpen(null)} onDone={reload} />}
    </div>
  );
}
