import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BookOpen, Library } from 'lucide-react';
import { useApi } from '../../lib/hooks';
import { Button, ErrorBox, Input, LinkButton, PageHeader, Spinner, Table } from '../../components/ui';

export default function Publish() {
  const [q, setQ] = useState('');
  const { data, error, loading } = useApi('/publishing/ready', q ? { q } : null);
  const nav = useNavigate();
  return (
    <div>
      <PageHeader
        title="Ready to publish"
        subtitle="Copy-edited manuscripts waiting to be linked to a volume and published"
        actions={<><LinkButton variant="secondary" to="/app/publish/volumes" icon={Library}>Volumes & issues</LinkButton><LinkButton variant="secondary" to="/app/publish/articles/new" icon={BookOpen}>Add legacy article</LinkButton></>}
      />
      <div className="mb-4 max-w-md"><Input placeholder="Search by manuscript ID or title" defaultValue={q} onKeyDown={(e) => e.key === 'Enter' && setQ(e.target.value)} onBlur={(e) => setQ(e.target.value)} /></div>
      <ErrorBox error={error} />
      {loading && !data ? <Spinner /> : (
        <Table
          rows={data || []}
          empty="No manuscripts are waiting to be published"
          columns={[
            { key: 'code', label: 'Manuscript ID', className: 'font-mono text-xs whitespace-nowrap' },
            { key: 'title', label: 'Title', render: (m) => <span className="font-medium">{m.title}</span> },
            { key: 'author', label: 'Corresponding author', render: (m) => m.authorInfo?.name },
            { key: 'x', label: '', render: (m) => <Button size="sm" onClick={() => nav(`/app/publish/articles/new?manuscriptId=${m.id}`)}>Publish</Button> },
          ]}
        />
      )}
    </div>
  );
}
