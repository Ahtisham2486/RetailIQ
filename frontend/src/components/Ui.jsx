export const fmt = (n) => (n === null || n === undefined ? '-' : Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 }));
export const day = (d) => (d ? String(d).slice(0, 10) : '');

export const Badge = ({ kind, children }) => <span className={`badge ${kind}`}>{children}</span>;
export const riskKind = { High: 'bad', Medium: 'warn', Low: 'good', None: 'muted' };

export function State({ loading, error, children }) {
  if (loading) return <p className="muted">Loading...</p>;
  if (error) return <p className="error" role="alert">{error}</p>;
  return children;
}

export const Kpi = ({ label, value }) => (
  <div className="card"><div className="muted small">{label}</div><div className="kpi">{value}</div></div>
);

export function Pager({ page, limit, total, onChange }) {
  const pages = Math.max(1, Math.ceil(total / limit));
  return (
    <div className="pager">
      <button className="ghost" disabled={page <= 1} onClick={() => onChange(page - 1)}>Previous</button>
      <span>Page {page} of {pages} ({total} items)</span>
      <button className="ghost" disabled={page >= pages} onClick={() => onChange(page + 1)}>Next</button>
    </div>
  );
}
