import { useParams } from 'react-router-dom';
import { useApi } from '../../lib/hooks';
import { publicImage } from '../../lib/api';
import { fmtDate } from '../../lib/format';
import { Badge, Empty, ErrorBox, PageHeader, Spinner } from '../../components/ui';
import { ArticleCard } from './Article';

export default function Issue() {
  const { id } = useParams();
  const { data: v, error, loading } = useApi(`/public/volumes/${id}`, null, [id]);
  if (loading) return <Spinner />;
  if (error) return <ErrorBox error={error} />;
  const sections = v.articles.reduce((acc, a) => { (acc[a.section || 'Articles'] ||= []).push(a); return acc; }, {});
  return (
    <div>
      <PageHeader back="/archive" title={v.title} subtitle={`Volume ${v.volume}, Issue ${v.issue} (${v.year}) · Published ${fmtDate(v.publishedAt)}`} />
      <div className="mb-6 flex flex-col gap-4 sm:flex-row">
        {v.coverImage && <img src={publicImage(v.coverImage)} alt="" className="h-56 w-40 rounded object-cover shadow" />}
        <div>
          {v.isCurrent && <Badge tone="green">Current issue</Badge>}
          <p className="mt-2 whitespace-pre-line text-slate-700">{v.description}</p>
        </div>
      </div>
      {!v.articles.length && <Empty title="No articles in this issue" />}
      <div className="space-y-6">
        {Object.entries(sections).map(([s, list]) => (
          <section key={s}>
            <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-brand-700">{s}</h2>
            <div className="space-y-3">{list.map((a) => <ArticleCard key={a.id} a={a} />)}</div>
          </section>
        ))}
      </div>
    </div>
  );
}
