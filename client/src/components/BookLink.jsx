// Wraps a journal "book": opens the issue's full PDF (volume.readUrl, set by the publisher/admin)
// in a new tab, or – when no read link is set – the issue page inside the portal.
import { Link } from 'react-router-dom';

export const isReadable = (v) => !!v?.readUrl && /^https?:\/\//i.test(v.readUrl);

export default function BookLink({ v, fallback, label, className, style, children }) {
  if (isReadable(v)) {
    return (
      <a href={v.readUrl} target="_blank" rel="noopener noreferrer" className={className} style={style}
        aria-label={`${label} – read the full issue (opens in a new tab)`} title="Read the full issue">
        {children}
      </a>
    );
  }
  return <Link to={fallback} className={className} style={style} aria-label={label}>{children}</Link>;
}
