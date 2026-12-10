import { User } from 'lucide-react';
import { useApi } from '../../lib/hooks';
import { publicImage } from '../../lib/api';
import { Badge, Empty, ErrorBox, PageHeader, Spinner } from '../../components/ui';
import { CmsContent } from './CmsPage';

function Person({ p }) {
  return (
    <div className="flex items-start gap-3 glass rounded-2xl p-4">
      {p.image ? <img src={publicImage(p.image)} alt="" className="h-14 w-14 rounded-full object-cover" /> : <span className="flex h-14 w-14 items-center justify-center rounded-full bg-brand-50 text-brand-600"><User className="h-6 w-6" /></span>}
      <div>
        <p className="font-semibold text-slate-800">{p.name}</p>
        {p.designation && <p className="text-sm text-slate-600">{p.designation}</p>}
        <p className="text-sm text-slate-500">{[p.affiliation, p.country].filter(Boolean).join(', ')}</p>
      </div>
    </div>
  );
}

export default function EditorialTeam() {
  const page = useApi('/public/pages/editorial-team');
  const team = useApi('/public/editorial-team');
  if (team.loading) return <Spinner />;
  if (team.error) return <ErrorBox error={team.error} />;
  const eic = team.data.filter((p) => p.roles.includes('EIC'));
  const board = team.data.filter((p) => !p.roles.includes('EIC'));
  return (
    <div className="space-y-6">
      <PageHeader title={page.data?.title || 'Editorial Team'} />
      {page.data?.content && <CmsContent content={page.data.content} />}
      <section>
        <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold text-brand-900">Editor-in-Chief <Badge tone="blue">{eic.length}</Badge></h2>
        {eic.length ? <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{eic.map((p) => <Person key={p.id} p={p} />)}</div> : <Empty title="Not listed" />}
      </section>
      <section>
        <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold text-brand-900">Editorial Board <Badge tone="blue">{board.length}</Badge></h2>
        {board.length ? <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{board.map((p) => <Person key={p.id} p={p} />)}</div> : <Empty title="Not listed" />}
      </section>
    </div>
  );
}
