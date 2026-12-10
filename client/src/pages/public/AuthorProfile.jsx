import { Link, useParams } from 'react-router-dom';
import { User } from 'lucide-react';
import { useApi } from '../../lib/hooks';
import { publicImage } from '../../lib/api';
import { fmtDate } from '../../lib/format';
import { Card, ErrorBox, Spinner } from '../../components/ui';

export default function AuthorProfile() {
  const { id } = useParams();
  const { data: p, error, loading } = useApi(`/public/authors/${id}`, null, [id]);
  if (loading) return <Spinner />;
  if (error) return <ErrorBox error={error} />;
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex items-center gap-4">
        {p.image ? <img src={publicImage(p.image)} alt="" className="h-20 w-20 rounded-full object-cover" /> : <span className="flex h-20 w-20 items-center justify-center rounded-full bg-brand-50 text-brand-600"><User className="h-8 w-8" /></span>}
        <div>
          <h1 className="text-2xl font-semibold text-brand-900">{p.name}</h1>
          <p className="text-slate-600">{[p.affiliation, p.country].filter(Boolean).join(', ')}</p>
          {(p.highestQualification || p.qualification) && <p className="text-sm text-slate-500">{[p.highestQualification, p.qualification].filter(Boolean).join(' · ')}</p>}
          {p.orcid && <a href={`https://orcid.org/${p.orcid}`} target="_blank" rel="noreferrer" className="text-sm text-emerald-700 hover:underline">ORCID {p.orcid}</a>}
        </div>
      </div>
      <Card title={`Publications in BJAS (${p.articles.length})`}>
        {p.articles.length ? <ul className="space-y-2">{p.articles.map((a) => <li key={a.id}><Link to={`/articles/${a.id}`} className="text-brand-700 hover:underline">{a.title}</Link><span className="ml-2 text-xs text-slate-500">{fmtDate(a.publishedAt)}</span></li>)}</ul> : <p className="text-sm text-slate-400">No publications yet.</p>}
      </Card>
    </div>
  );
}
