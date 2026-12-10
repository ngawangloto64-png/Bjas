import { useState } from 'react';
import { useApi } from '../../lib/hooks';
import { Empty, ErrorBox, PageHeader, Spinner, Tabs } from '../../components/ui';
import { AnnouncementItem } from './Home';

const TYPES = [['ALL', 'All'], ['GENERAL', 'General'], ['CALL_FOR_PAPERS', 'Calls for papers'], ['CALL_FOR_ABSTRACTS', 'Calls for abstracts'], ['CALL_FOR_PROPOSALS', 'Calls for proposals']];

export default function Announcements() {
  const { data, error, loading } = useApi('/public/announcements');
  const [tab, setTab] = useState('ALL');
  if (loading) return <Spinner />;
  if (error) return <ErrorBox error={error} />;
  const rows = data.filter((a) => tab === 'ALL' || a.type === tab);
  return (
    <div>
      <PageHeader title="Announcements" subtitle="News, calls for papers and calls for abstracts" />
      <Tabs value={tab} onChange={setTab} tabs={TYPES.map(([value, label]) => ({ value, label, count: value === 'ALL' ? data.length : data.filter((a) => a.type === value).length }))} />
      {rows.length ? <div className="space-y-4 glass rounded-2xl p-5">{rows.map((a) => <AnnouncementItem key={a.id} a={a} />)}</div> : <Empty title="No announcements" />}
    </div>
  );
}
