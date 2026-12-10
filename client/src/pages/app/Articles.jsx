import { useNavigate, useSearchParams } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { useApi } from '../../lib/hooks';
import { fmtDate } from '../../lib/format';
import { Badge, Checkbox, ErrorBox, Input, LinkButton, PageHeader, Select, Spinner, Table } from '../../components/ui';

export default function Articles() {
  const [sp, setSp] = useSearchParams();
  const nav = useNavigate();
  const params = { volumeId: sp.get('volumeId') || '', noDoi: sp.get('noDoi') || '', q: sp.get('q') || '' };
  const { data, error, loading } = useApi('/publishing/articles', params);
  const vols = useApi('/publishing/volumes');
  const set = (k, v) => { const n = new URLSearchParams(sp); if (v) n.set(k, v); else n.delete(k); setSp(n, { replace: true }); };
  return (
    <div>
      <PageHeader back="/app/publish" title="Published articles" actions={<LinkButton to="/app/publish/articles/new" icon={Plus}>Add article</LinkButton>} />
      <div className="mb-4 grid gap-3 glass rounded-2xl p-3 sm:grid-cols-3">
        <Input placeholder="Search article ID or title" defaultValue={params.q} onKeyDown={(e) => e.key === 'Enter' && set('q', e.target.value)} onBlur={(e) => set('q', e.target.value)} />
        <Select value={params.volumeId} onChange={(e) => set('volumeId', e.target.value)} placeholder="All volumes" options={(vols.data || []).map((v) => ({ value: v.id, label: `Vol ${v.volume} Issue ${v.issue} (${v.year})` }))} />
        <Checkbox className="self-center" label="Only articles without a DOI" checked={params.noDoi === 'true'} onChange={(e) => set('noDoi', e.target.checked ? 'true' : '')} />
      </div>
      <ErrorBox error={error} />
      {loading && !data ? <Spinner /> : (
        <Table
          rows={data || []}
          onRowClick={(a) => nav(`/app/publish/articles/${a.id}`)}
          empty="No articles"
          columns={[
            { key: 'articleCode', label: 'Article ID', className: 'font-mono text-xs whitespace-nowrap' },
            { key: 'title', label: 'Title', render: (a) => <span className="font-medium">{a.title}</span> },
            { key: 'vol', label: 'Volume', className: 'whitespace-nowrap', render: (a) => `Vol ${a.volume.volume} (${a.volume.issue}) ${a.volume.year}` },
            { key: 'doi', label: 'DOI', render: (a) => a.doi || <Badge tone="amber">Not recorded</Badge> },
            { key: 'stats', label: 'Views / downloads', render: (a) => `${a.views} / ${a.downloads}` },
            { key: 'cited', label: 'Cited by', render: (a) => a._count?.citedBy ?? 0 },
            { key: 'publishedAt', label: 'Published', className: 'whitespace-nowrap', render: (a) => fmtDate(a.publishedAt) },
            { key: 'migrated', label: '', render: (a) => (a.migrated ? <Badge>Migrated</Badge> : null) },
          ]}
        />
      )}
    </div>
  );
}
