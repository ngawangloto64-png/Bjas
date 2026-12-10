import { Link } from 'react-router-dom';
import { useApi } from '../../lib/hooks';
import { Card, ErrorBox, Grid, PageHeader, Spinner } from '../../components/ui';
import { ChartView } from '../../components/workflow';

function Stat({ label, value }) {
  return <div className="glass rounded-2xl p-4"><p className="text-xs font-medium uppercase text-slate-500">{label}</p><p className="mt-1 text-2xl font-semibold text-brand-700">{value ?? '—'}</p></div>;
}
function TopList({ title, rows, metric }) {
  return (
    <Card title={title}>
      {rows.length ? (
        <ol className="space-y-2 text-sm">
          {rows.map((r, i) => (
            <li key={r.id} className="flex gap-2"><span className="w-4 text-slate-400">{i + 1}.</span><Link to={`/articles/${r.id}`} className="flex-1 text-brand-700 hover:underline">{r.title}</Link><span className="font-medium text-slate-600">{r[metric]}</span></li>
          ))}
        </ol>
      ) : <p className="text-sm text-slate-400">No data yet</p>}
    </Card>
  );
}

function PieCard({ title, data = [], name }) {
  return (
    <Card title={title}>
      <ChartView chart={{ title, type: 'pie', data }} exportName={name} height={280} />
    </Card>
  );
}

export default function Statistics() {
  const { data: s, error, loading } = useApi('/public/stats');
  if (loading) return <Spinner />;
  if (error) return <ErrorBox error={error} />;
  return (
    <div className="space-y-6">
      <PageHeader title="Journal statistics" subtitle="Live figures for the Bhutan Journal of Animal Science" />
      <Grid cols={4}>
        <Stat label="Articles published" value={s.published} />
        <Stat label="Submissions received" value={s.submissions} />
        <Stat label="Acceptance rate" value={s.acceptanceRate != null ? `${s.acceptanceRate}%` : '—'} />
        <Stat label="Impact factor (2-year)" value={s.impactFactor ?? '—'} />
        <Stat label="Article views" value={s.views} />
        <Stat label="Downloads" value={s.downloads} />
        <Stat label="BJAS citations" value={s.citations} />
        <Stat label="Countries reached" value={s.visitorsByCountry.length} />
      </Grid>
      <Grid cols={3}>
        <TopList title="Most cited" rows={s.mostCited} metric="citations" />
        <TopList title="Most viewed" rows={s.mostViewed} metric="views" />
        <TopList title="Most downloaded" rows={s.mostDownloaded} metric="downloads" />
      </Grid>
      <Grid cols={2}>
        <PieCard title="Submission outcomes" data={s.submissionOutcome} name="bjas-submission-outcomes" />
        <PieCard title="Reader engagement" data={[{ name: 'Views', value: s.views }, { name: 'Downloads', value: s.downloads }].filter((d) => d.value)} name="bjas-views-vs-downloads" />
        <PieCard title="Published articles by category" data={s.articlesByCategory} name="bjas-articles-by-category" />
        <PieCard title="Published articles by section" data={s.articlesBySection} name="bjas-articles-by-section" />
      </Grid>
      <Grid cols={2}>
        <PieCard title="Visitors by country (share)" data={s.visitorsByCountry.map((v) => ({ name: v.country, value: v.visits }))} name="bjas-visitors-share" />
        <Card title="Visitors by country">
          <ChartView chart={{ title: 'Visitors by country', type: 'bar', data: s.visitorsByCountry.map((v) => ({ name: v.country, value: v.visits })) }} exportName="bjas-visitors-by-country" />
        </Card>
      </Grid>
    </div>
  );
}
