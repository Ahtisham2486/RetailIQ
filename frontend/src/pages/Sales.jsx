import { useState } from 'react';
import { api } from '../api.js';
import { useApi } from '../hooks/useApi.js';
import { State, Pager, fmt, day } from '../components/Ui.jsx';

const MAX_MB = 5;

export default function Sales() {
  const [csv, setCsv] = useState('');
  const [fileName, setFileName] = useState('');
  const [preview, setPreview] = useState(null);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [allowDuplicateRows, setAllowDuplicateRows] = useState(false);
  const [page, setPage] = useState(1);
  const [importsPage, setImportsPage] = useState(1);
  const history = useApi(`/sales?limit=8&page=${page}`, { raw: true });
  const imports = useApi(`/sales/imports?limit=5&page=${importsPage}`, { raw: true });

  const onFile = async (e) => {
    const file = e.target.files[0];
    setPreview(null); setResult(null); setError('');
    setAllowDuplicateRows(false);
    setCsv('');
    setFileName('');
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.csv')) return setError('Please choose a .csv file');
    if (file.size > MAX_MB * 1024 * 1024) return setError(`File is larger than ${MAX_MB} MB`);
    setFileName(file.name);
    try { setCsv(await file.text()); }
    catch { setError('Unable to read the selected CSV file'); }
  };

  const run = async (path, setter, extra = {}) => {
    setBusy(true); setError('');
    try {
      const response = await api(path, { method: 'POST', body: { csv, fileName, ...extra } });
      setter(response);
      return response;
    } catch (err) { setError(err.message); return null; }
    finally { setBusy(false); }
  };

  const doImport = async () => {
    const imported = await run('/sales/import', setResult, { allowDuplicateRows });
    if (imported) {
      setPreview(null);
      history.reload();
      setImportsPage(1);
      imports.reload();
    }
  };
  const undoImport = async (importId) => {
    if (!window.confirm('Undo this import and remove its sales records? Saved forecasts will also be cleared; generate new forecasts after undoing.')) return;
    setBusy(true); setError('');
    try {
      await api(`/sales/imports/${importId}/undo`, { method: 'POST' });
      imports.reload();
      history.reload();
      setResult(null);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };

  return (
    <>
      <h2>Sales import</h2>
      <div className="card">
        <p className="muted small">CSV columns: <code>date</code> (YYYY-MM-DD), <code>sku</code>, <code>quantity</code>, <code>unit_price</code>. Every SKU must already exist in Products.</p>
        <input type="file" accept=".csv" disabled={busy} onChange={onFile} />
        <div className="actions">
          <button disabled={!csv || busy} onClick={() => run('/sales/import/preview', setPreview)}>1. Check file</button>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
      </div>

      {preview && (
        <div className="card">
          <h3>Preview of {fileName}</h3>
          <p>{preview.total} rows: <strong className="goodtext">{preview.validCount} valid</strong>, <strong className="badtext">{preview.invalidCount} invalid</strong>. Nothing is saved yet.</p>
          {preview.previousImport && (
            <p className="error" role="alert">
              This matches a successful import ({preview.previousImport.fileName || 'unnamed file'}, {day(preview.previousImport.createdAt)}).
              Undo that import from Import history before importing this file again.
            </p>
          )}
          {preview.duplicateRows?.length > 0 && (
            <div className="card">
              <p className="warntext">{preview.duplicateRows.length} rows exactly repeat earlier rows in this file. They may be legitimate separate transactions, so review and confirm before importing.</p>
              <ul className="small">{preview.duplicateRows.slice(0, 10).map((row) => <li key={row.row}>Row {row.row} repeats row {row.duplicateOf}</li>)}</ul>
              {preview.duplicateRows.length > 10 && <p className="small muted">Showing the first 10 duplicate pairs.</p>}
              <label className="inline"><input type="checkbox" checked={allowDuplicateRows} onChange={(e) => setAllowDuplicateRows(e.target.checked)} /> I confirm these repeated rows are separate sales</label>
            </div>
          )}
          {preview.errors.length > 0 && (
            <table><thead><tr><th>Row</th><th>Problem (these rows will be skipped)</th></tr></thead>
              <tbody>{preview.errors.map((e) => <tr key={e.row}><td>{e.row}</td><td>{e.reason}</td></tr>)}</tbody></table>
          )}
          {preview.sample.length > 0 && (<>
            <p className="small muted">First valid rows:</p>
            <table><thead><tr><th>Date</th><th>SKU</th><th>Qty</th><th>Unit price</th><th>Revenue</th></tr></thead>
              <tbody>{preview.sample.map((r, i) => <tr key={i}><td>{r.date}</td><td>{r.sku}</td><td>{r.quantity}</td><td>{fmt(r.unitPrice)}</td><td>{fmt(r.revenue)}</td></tr>)}</tbody></table>
          </>)}
          <div className="actions"><button disabled={busy || preview.validCount === 0 || Boolean(preview.previousImport) || (preview.duplicateRows?.length > 0 && !allowDuplicateRows)} onClick={doImport}>2. Import {preview.validCount} valid rows</button></div>
        </div>
      )}

      {result && <p className="card goodtext">Imported {result.imported} rows. Rejected {result.rejected}.</p>}

      <h3 id="import-history">Import history</h3>
      <State loading={imports.loading} error={imports.error}>
        {imports.data && (
          <div className="card">
            {imports.data.data.length === 0 ? <p className="muted">Completed imports will appear here.</p> : (
              <table><thead><tr><th>File</th><th>Imported</th><th>Rejected</th><th>Status</th><th>Date</th><th /></tr></thead>
                <tbody>{imports.data.data.map((batch) => (
                  <tr key={batch.importId}>
                    <td>{batch.fileName || 'Unnamed file'}{batch.rejected > 0 && batch.status === 'imported' && <details><summary>Review rejected rows</summary>
                      <table><thead><tr><th>Row</th><th>Problem</th></tr></thead><tbody>{batch.rowIssues.map((issue) => <tr key={issue.row}><td>{issue.row}</td><td>{issue.reason}</td></tr>)}</tbody></table>
                      {batch.rejected > batch.rowIssues.length && <p className="small muted">Showing the first {batch.rowIssues.length} rejected rows.</p>}
                    </details>}</td>
                    <td>{batch.imported}</td><td>{batch.rejected}</td><td>{batch.status}</td><td>{day(batch.createdAt)}</td>
                    <td>{batch.status === 'imported' && <button className="ghost" disabled={busy} onClick={() => undoImport(batch.importId)}>Undo</button>}</td>
                  </tr>
                ))}</tbody></table>
            )}
            <Pager page={imports.data.page} limit={imports.data.limit} total={imports.data.total} onChange={setImportsPage} />
          </div>
        )}
      </State>

      <h3>Recent sales</h3>
      <State loading={history.loading} error={history.error}>
        {history.data && (
          <div className="card">
            {history.data.data.length === 0 ? <p className="muted">No sales yet.</p> : (
              <table><thead><tr><th>Date</th><th>SKU</th><th>Qty</th><th>Unit price</th><th>Revenue</th></tr></thead>
                <tbody>{history.data.data.map((s) => <tr key={s._id}><td>{day(s.date)}</td><td>{s.sku}</td><td>{s.quantity}</td><td>{fmt(s.unitPrice)}</td><td>{fmt(s.revenue)}</td></tr>)}</tbody></table>
            )}
            <Pager page={history.data.page} limit={history.data.limit} total={history.data.total} onChange={setPage} />
          </div>
        )}
      </State>
    </>
  );
}
