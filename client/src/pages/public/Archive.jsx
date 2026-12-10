import { Link } from 'react-router-dom';
import { useApi } from '../../lib/hooks';
import { publicImage } from '../../lib/api';
import { fmtDate } from '../../lib/format';
import { Badge, Empty, ErrorBox, PageHeader, Spinner } from '../../components/ui';

export default function Archive() {
  const { data, error, loading } = useApi('/public/archive');
  if (loading) return <Spinner />;
  if (error) return <ErrorBox error={error} />;
  const byYear = data.reduce((acc, v) => { (acc[v.year] ||= []).push(v); return acc; }, {});
  const years = Object.keys(byYear).sort((a, b) => b - a);
  return (
    <div>
      <PageHeader title="Archive" subtitle="All published volumes and issues of the Bhutan Journal of Animal Science" />
      {!years.length && <Empty title="No published issues yet" />}
      <div className="space-y-8">
        {years.map((y) => (
          <section key={y}>
            <h2 className="mb-3 border-b border-slate-200 pb-1 text-lg font-semibold text-brand-900">{y}</h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {byYear[y].map((v) => (
                <Link key={v.id} to={`/issues/${v.id}`} className="group overflow-hidden glass rounded-2xl hover:border-brand-300">
                  <div className="flex aspect-[3/4] items-center justify-center bg-brand-50">
                    {v.coverImage ? <img src={publicImage(v.coverImage)} alt="" className="h-full w-full object-cover" /> : <span className="text-3xl font-bold text-brand-200">BJAS</span>}
                  </div>
                  <div className="p-3">
                    <p className="text-xs font-medium text-saffron-500">Vol {v.volume}, Issue {v.issue}</p>
                    <p className="font-semibold text-brand-900 group-hover:underline">{v.title}</p>
                    <p className="mt-1 text-xs text-slate-500">{v._count.articles} article(s) · {fmtDate(v.publishedAt)}</p>
                    {v.isCurrent && <Badge tone="green" className="mt-1">Current issue</Badge>}
                  </div>
                </Link>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
