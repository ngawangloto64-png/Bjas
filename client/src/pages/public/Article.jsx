import { Link, useParams } from 'react-router-dom';
import { Download, Eye, Quote, ExternalLink } from 'lucide-react';
import { useApi } from '../../lib/hooks';
import { publicImage } from '../../lib/api';
import { fmtDate } from '../../lib/format';
import { Badge, Card, ErrorBox, Spinner } from '../../components/ui';

export function AuthorsLine({ authors = [] }) {
  return (
    <span>
      {authors.map((a, i) => (
        <span key={`${a.name}-${i}`}>
          {i > 0 && ', '}
          {a.name}{a.isCorresponding && <sup title="Corresponding author">*</sup>}
          {a.orcid && <a href={`https://orcid.org/${a.orcid}`} target="_blank" rel="noreferrer" className="ml-0.5 align-super text-[10px] font-semibold text-emerald-600" title={`ORCID ${a.orcid}`}>iD</a>}
        </span>
      ))}
    </span>
  );
}

export function ArticleCard({ a, showVolume }) {
  return (
    <article className="glass rounded-2xl p-4 shadow-sm transition hover:border-brand-200">
      <div className="mb-1 flex flex-wrap items-center gap-2">
        {a.section && <Badge tone="blue">{a.section}</Badge>}
        {a.categories?.map((c) => <Badge key={c}>{c}</Badge>)}
      </div>
      <Link to={`/articles/${a.id}`} className="text-base font-semibold text-brand-900 hover:text-brand-600 hover:underline">{a.title}</Link>
      <p className="mt-1 text-sm text-slate-600"><AuthorsLine authors={a.authors} /></p>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
        {showVolume && a.volume && <Link to={`/issues/${a.volume.id}`} className="hover:underline">Vol {a.volume.volume}, Issue {a.volume.issue} ({a.volume.year})</Link>}
        {a.pages && <span>pp. {a.pages}</span>}
        <span>{fmtDate(a.publishedAt)}</span>
        <span className="inline-flex items-center gap-1"><Eye className="h-3.5 w-3.5" />{a.views}</span>
        <span className="inline-flex items-center gap-1"><Download className="h-3.5 w-3.5" />{a.downloads}</span>
        {a.citedByCount > 0 && <span className="inline-flex items-center gap-1"><Quote className="h-3.5 w-3.5" />Cited by {a.citedByCount}</span>}
        {a.doi && <a href={`https://doi.org/${a.doi}`} target="_blank" rel="noreferrer" className="text-brand-600 hover:underline">DOI: {a.doi}</a>}
      </div>
    </article>
  );
}

export default function Article() {
  const { id } = useParams();
  const { data: a, error, loading } = useApi(`/public/articles/${id}`, null, [id]);
  if (loading) return <Spinner />;
  if (error) return <ErrorBox error={error} />;
  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_18rem]">
      <div className="space-y-6">
        <div>
          <p className="text-sm text-slate-500">
            <Link to={`/issues/${a.volume.id}`} className="hover:underline">Vol {a.volume.volume}, Issue {a.volume.issue} ({a.volume.year})</Link>
            {a.section && <> · {a.section}</>}
          </p>
          <h1 className="mt-1 text-2xl font-bold leading-snug text-brand-900">{a.title}</h1>
          <p className="mt-2 text-slate-700"><AuthorsLine authors={a.authors} /></p>
          {a.authors.some((x) => x.affiliation) && (
            <ul className="mt-1 text-xs text-slate-500">
              {[...new Set(a.authors.map((x) => x.affiliation).filter(Boolean))].map((af) => <li key={af}>{af}</li>)}
            </ul>
          )}
          <div className="mt-2 flex flex-wrap gap-2">{a.categories.map((c) => <Badge key={c}>{c}</Badge>)}</div>
        </div>
        {a.abstract && <Card title="Abstract"><p className="whitespace-pre-line leading-relaxed text-slate-700">{a.abstract}</p></Card>}
        {a.keywords?.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-medium text-slate-700">Keywords:</span>
            {a.keywords.map((k) => <Link key={k} to={`/search?keyword=${encodeURIComponent(k)}`} className="rounded bg-slate-100 px-2 py-0.5 text-slate-700 hover:bg-brand-50">{k}</Link>)}
          </div>
        )}
        <Card title={`References cited (${a.cited.length})`}>
          {a.cited.length ? (
            <ol className="list-decimal space-y-2 pl-5 text-sm text-slate-700">
              {a.cited.map((c) => (
                <li key={c.id}>
                  {c.text}
                  {c.bjasArticle && <Link to={`/articles/${c.bjasArticle.id}`} className="ml-2 inline-flex items-center gap-1 text-xs font-medium text-brand-600 hover:underline"><ExternalLink className="h-3 w-3" />BJAS article</Link>}
                </li>
              ))}
            </ol>
          ) : <p className="text-sm text-slate-400">No citations recorded.</p>}
        </Card>
        <Card title={`Cited by (${a.citedBy.length})`}>
          {a.citedBy.length ? (
            <ul className="space-y-2 text-sm">
              {a.citedBy.map((c) => (
                <li key={c.id}><Link to={`/articles/${c.id}`} className="font-medium text-brand-700 hover:underline">{c.title}</Link><span className="block text-xs text-slate-500">{c.authors.join(', ')} · {fmtDate(c.publishedAt)}</span></li>
              ))}
            </ul>
          ) : <p className="text-sm text-slate-400">Not yet cited by other BJAS articles.</p>}
        </Card>
      </div>
      <aside className="space-y-4">
        {(a.coverImage || a.volume) && a.coverImage && <img src={publicImage(a.coverImage)} alt="" className="w-full rounded-lg border object-cover" />}
        {a.hasPdf && (
          <a href={`/api/public/articles/${a.id}/download`} className="flex w-full items-center justify-center gap-2 rounded-md bg-brand-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-600">
            <Download className="h-4 w-4" />Download PDF
          </a>
        )}
        <Card>
          <dl className="space-y-3 text-sm">
            <div className="flex justify-between"><dt className="text-slate-500">Article ID</dt><dd className="font-medium">{a.articleCode}</dd></div>
            {a.manuscriptCode && <div className="flex justify-between"><dt className="text-slate-500">Manuscript ID</dt><dd>{a.manuscriptCode}</dd></div>}
            <div className="flex justify-between"><dt className="text-slate-500">Published</dt><dd>{fmtDate(a.publishedAt)}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-500">Pages</dt><dd>{a.pages}</dd></div>
            {a.doi && <div><dt className="text-slate-500">DOI</dt><dd><a className="break-all text-brand-600 hover:underline" href={`https://doi.org/${a.doi}`} target="_blank" rel="noreferrer">{a.doi}</a></dd></div>}
            <div className="grid grid-cols-3 gap-2 border-t pt-3 text-center">
              <div><p className="text-lg font-semibold text-brand-700">{a.views}</p><p className="text-xs text-slate-500">Views</p></div>
              <div><p className="text-lg font-semibold text-brand-700">{a.downloads}</p><p className="text-xs text-slate-500">Downloads</p></div>
              <div><p className="text-lg font-semibold text-brand-700">{a.citedBy.length}</p><p className="text-xs text-slate-500">Cited by</p></div>
            </div>
          </dl>
        </Card>
      </aside>
    </div>
  );
}
