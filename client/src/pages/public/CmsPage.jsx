import { Fragment } from 'react';
import { useParams } from 'react-router-dom';
import { Mail, Phone } from 'lucide-react';
import { useApi } from '../../lib/hooks';
import { fmtDate } from '../../lib/format';
import { ErrorBox, PageHeader, Spinner } from '../../components/ui';

// CMS pages are plain text edited by the web manager. Light formatting:
//   "## Heading" starts a section · e-mail addresses, phone numbers and URLs become links.
const TOKEN = /([\w.+-]+@[\w-]+\.[\w.-]+)|(https?:\/\/[^\s]+)|(\+?\d[\d\s-]{6,}\d)/g;

function Linkify({ text }) {
  const out = [];
  let last = 0;
  for (const m of text.matchAll(TOKEN)) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const [v, email, url, phone] = m;
    if (email) out.push(<a key={m.index} href={`mailto:${email}`} className="inline-flex items-center gap-1 text-brand-600 hover:underline"><Mail className="h-3.5 w-3.5" />{email}</a>);
    else if (url) out.push(<a key={m.index} href={url} target="_blank" rel="noreferrer" className="text-brand-600 hover:underline">{url}</a>);
    else if (phone) out.push(<a key={m.index} href={`tel:${phone.replace(/[^\d+]/g, '')}`} className="inline-flex items-center gap-1 text-brand-600 hover:underline"><Phone className="h-3.5 w-3.5" />{phone.trim()}</a>);
    else out.push(v);
    last = m.index + v.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

function Lines({ text }) {
  const lines = text.split('\n');
  return lines.map((l, i) => {
    // "Label: value" lines get a bold label, like the old contact page
    const kv = /^([A-Za-z][\w /&-]{1,24}):\s+(.+)$/.exec(l);
    return (
      <Fragment key={i}>
        {kv ? <><span className="font-medium text-slate-800">{kv[1]}:</span> <Linkify text={kv[2]} /></> : <Linkify text={l} />}
        {i < lines.length - 1 && <br />}
      </Fragment>
    );
  });
}

function parse(content) {
  const parts = String(content || '').split(/^##\s+/m);
  return {
    intro: parts[0].trim(),
    sections: parts.slice(1).map((p) => { const [h, ...rest] = p.split('\n'); return { heading: h.trim(), body: rest.join('\n').trim() }; }),
  };
}

export function CmsContent({ content, columns = false }) {
  const { intro, sections } = parse(content);
  return (
    <div className="max-w-4xl space-y-6 leading-relaxed text-slate-700">
      {intro && <div className="space-y-3">{intro.split(/\n{2,}/).map((p, i) => <p key={i}><Lines text={p} /></p>)}</div>}
      {sections.length > 0 && (
        <div className={columns ? 'grid gap-4 sm:grid-cols-2' : 'space-y-6'}>
          {sections.map((s) => (
            <section key={s.heading} className={columns ? 'rounded-xl bg-white/60 p-5 ring-1 ring-slate-900/5' : ''}>
              <h2 className="mb-2 text-base font-semibold text-slate-900">{s.heading}</h2>
              {s.body.split(/\n{2,}/).map((p, i) => <p key={i} className="mb-2"><Lines text={p} /></p>)}
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

export default function CmsPage() {
  const { slug } = useParams();
  const { data, error, loading } = useApi(`/public/pages/${slug}`, null, [slug]);
  if (loading) return <Spinner />;
  if (error) return <ErrorBox error={error.status === 404 ? new Error('This page is not available.') : error} />;
  return (
    <div>
      <PageHeader title={data.title} subtitle={`Last updated ${fmtDate(data.updatedAt)}`} />
      <div className="glass rounded-2xl p-6"><CmsContent content={data.content} columns={slug === 'contact'} /></div>
    </div>
  );
}
