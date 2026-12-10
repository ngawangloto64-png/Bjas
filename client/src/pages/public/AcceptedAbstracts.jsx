import { useApi } from '../../lib/hooks';
import { fmtDate } from '../../lib/format';
import { Card, Empty, ErrorBox, PageHeader, Spinner, Table } from '../../components/ui';

export default function AcceptedAbstracts() {
  const { data, error, loading } = useApi('/public/accepted-abstracts');
  if (loading) return <Spinner />;
  if (error) return <ErrorBox error={error} />;
  return (
    <div className="space-y-6">
      <PageHeader title="Accepted abstracts" subtitle="Abstracts accepted for presentation at research symposia" />
      {!data.length && <Empty title="No accepted abstract lists have been published yet" />}
      {data.map((e) => (
        <Card key={e.id} title={`${e.title} — ${e.venue}, ${fmtDate(e.eventFrom)} to ${fmtDate(e.eventTo)}`} bodyClass="p-0">
          <Table rowKey="code" rows={e.abstracts} empty="No accepted abstracts" columns={[
            { key: 'code', label: 'Abstract ID', className: 'whitespace-nowrap' },
            { key: 'title', label: 'Title' },
            { key: 'author', label: 'Author(s)', render: (a) => [a.author, ...a.coAuthors].filter(Boolean).join(', ') },
            { key: 'affiliation', label: 'Affiliation' },
          ]} />
        </Card>
      ))}
    </div>
  );
}
