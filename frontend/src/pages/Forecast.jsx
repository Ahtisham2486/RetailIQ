import { useState } from 'react';
import { LineChart, Line, XAxis, YAxis, Tooltip, Legend, CartesianGrid, ResponsiveContainer } from 'recharts';
import { api } from '../api.js';
import { useApi } from '../hooks/useApi.js';
import { State, Badge, fmt } from '../components/Ui.jsx';

const NAMES = { naive: 'Last day baseline', moving_avg_7: '7-day average baseline', seasonal_naive: 'Same weekday baseline', ridge: 'ML model (Ridge)', moving_avg_7_fallback: '7-day average fallback' };
const pct = (x) => (x === null || x === undefined ? '-' : `${(x * 100).toFixed(1)}%`);

export default function Forecast() {
  const list = useApi('/forecasts');
  const evaluation = useApi('/forecasts/evaluation');
  const [selected, setSelected] = useState(null);
  const [evaluationSelected, setEvaluationSelected] = useState(null);
  const detail = useApi(selected ? `/forecasts/${selected}` : null);
  const [horizon, setHorizon] = useState(7);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const generate = async () => {
    setBusy(true); setError('');
    try {
      await api('/forecasts/generate', { method: 'POST', body: { horizonDays: Number(horizon) } });
      await Promise.all([list.reload(), evaluation.reload()]);
      detail.reload();
    }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };

  let chart = [];
  if (detail.data) {
    const { history, forecast } = detail.data;
    chart = history.map((h) => ({ date: h.date, actual: h.qty }));
    chart[chart.length - 1].estimate = chart[chart.length - 1].actual; // joins the two lines
    chart = [...chart, ...forecast.predictions.map((p) => ({ date: p.date, estimate: p.quantity }))];
  }

  return (
    <>
      <h2>Demand forecast</h2>
      <div className="card">
        <p className="muted small">A Python model learns from past daily sales and estimates the next days. It is tested on recent days it never saw, and compared with simple baselines. Results are <strong>estimates</strong>.</p>
        <div className="actions">
          <label className="inline">Days ahead
            <select value={horizon} onChange={(e) => setHorizon(e.target.value)}><option>7</option><option>14</option><option>30</option></select>
          </label>
          <button disabled={busy} onClick={generate}>{busy ? 'Working...' : 'Generate forecasts'}</button>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
      </div>

      <State loading={list.loading} error={list.error}>
        {list.data && (list.data.length === 0 ? <p className="muted">No forecasts yet. Import sales, then click Generate.</p> : (
          <div className="card">
            <table>
              <thead><tr><th>Product</th><th>Method used</th><th>Holdout WAPE</th><th>Forecast dates</th><th>Estimated units / day</th><th /></tr></thead>
              <tbody>{list.data.map((r) => (
                <tr key={r.productId} className={selected === r.productId ? 'selected' : ''}>
                  <td>{r.name}</td>
                  <td>{NAMES[r.chosenModel] ?? r.chosenModel}{r.mlBeatsBaseline === true && <span className="table-subtitle">ML improved on the baseline</span>}{r.warnings?.map((warning) => <span className="table-subtitle warntext" key={warning}>{warning}</span>)}</td>
                  <td>{r.chosenWape === null || r.chosenWape === undefined ? 'Not scored' : pct(r.chosenWape)}</td>
                  <td>{r.forecastStart ?? '—'}{r.forecastEnd && r.forecastEnd !== r.forecastStart ? ` to ${r.forecastEnd}` : ''}</td>
                  <td>{fmt(r.avgDaily)}</td>
                  <td className="right"><button className="link" onClick={() => setSelected(r.productId)}>View</button></td>
                </tr>
              ))}</tbody>
            </table>
            <p className="small muted">Holdout WAPE is historical forecast error on days withheld from training; it is a reliability signal, not a confidence interval or guarantee. “Not scored” means a fallback or insufficient test data was used.</p>
          </div>
        ))}
      </State>

      <h3>Forecast accuracy against actual sales</h3>
      <p className="muted small">Compares saved predictions with imported sales through {evaluation.data?.asOf ?? 'the latest sales date'}. Missing product sales are treated as zero; import complete data for meaningful results.</p>
      <State loading={evaluation.loading} error={evaluation.error}>
        {evaluation.data && (evaluation.data.products.length === 0 ? (
          <div className="card"><p className="muted">No forecasted dates have actual sales data yet. Import sales through forecast dates to measure accuracy.</p></div>
        ) : (
          <div className="card">
            <table>
              <thead><tr><th>Product</th><th>Evaluated days</th><th>MAE (units/day)</th><th>WAPE</th><th /></tr></thead>
              <tbody>{evaluation.data.products.map((product) => (
                <tr key={product.productId} className={evaluationSelected === product.productId ? 'selected' : ''}>
                  <td>{product.name}<span className="table-subtitle">{product.sku}</span></td>
                  <td>{product.evaluatedDays}</td><td>{fmt(product.mae)}</td><td>{pct(product.wape)}</td>
                  <td className="right"><button className="link" onClick={() => setEvaluationSelected(product.productId)}>Compare</button></td>
                </tr>
              ))}</tbody>
            </table>
            {evaluationSelected && (() => {
              const product = evaluation.data.products.find((row) => row.productId === evaluationSelected);
              if (!product) return null;
              return (
                <div className="evaluation-chart">
                  <h3>{product.name}: predicted versus actual (recent 30 evaluated days)</h3>
                  <div style={{ height: 260 }}>
                    <ResponsiveContainer>
                      <LineChart data={product.points}>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                        <XAxis dataKey="date" tickFormatter={(date) => date.slice(5)} tick={{ fill: 'var(--chart-axis)', fontSize: 12 }} axisLine={{ stroke: 'var(--app-border)' }} tickLine={false} />
                        <YAxis tick={{ fill: 'var(--chart-axis)', fontSize: 12 }} axisLine={{ stroke: 'var(--app-border)' }} tickLine={false} />
                        <Tooltip contentStyle={{ background: '#f8fbfc', border: '1px solid #aab9be', borderRadius: 8 }} labelStyle={{ color: '#10232f' }} itemStyle={{ color: '#10232f' }} /><Legend wrapperStyle={{ color: '#d6e1e4', fontSize: 12 }} />
                        <Line type="monotone" dataKey="actual" name="Actual sales" stroke="var(--chart-actual)" dot={false} strokeWidth={2} />
                        <Line type="monotone" dataKey="predicted" name="Forecast" stroke="var(--chart-forecast)" dot={false} strokeWidth={2} />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              );
            })()}
            <p className="small muted">MAE is average absolute unit error. WAPE is total absolute error divided by actual units; it is unavailable when actual sales total zero. Each date uses the most recently generated forecast that covers it.</p>
          </div>
        ))}
      </State>

      {selected && (
        <State loading={detail.loading} error={detail.error}>
          {detail.data && (
            <div className="card">
              <h3>{detail.data.product.name}: last 60 days and estimated demand</h3>
              <p className="small muted">Forecast period: {detail.data.forecast.predictions[0]?.date ?? '—'} to {detail.data.forecast.predictions.at(-1)?.date ?? '—'} · based on sales through {String(detail.data.forecast.asOf).slice(0, 10)} · method: {NAMES[detail.data.forecast.chosenModel] ?? detail.data.forecast.chosenModel}</p>
              <div style={{ height: 280 }}>
                <ResponsiveContainer>
                  <LineChart data={chart}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                    <XAxis dataKey="date" tickFormatter={(d) => d.slice(5)} tick={{ fill: 'var(--chart-axis)', fontSize: 12 }} axisLine={{ stroke: 'var(--app-border)' }} tickLine={false} />
                    <YAxis tick={{ fill: 'var(--chart-axis)', fontSize: 12 }} axisLine={{ stroke: 'var(--app-border)' }} tickLine={false} />
                    <Tooltip contentStyle={{ background: '#f8fbfc', border: '1px solid #aab9be', borderRadius: 8 }} labelStyle={{ color: '#10232f' }} itemStyle={{ color: '#10232f' }} /><Legend wrapperStyle={{ color: '#d6e1e4', fontSize: 12 }} />
                    <Line type="monotone" dataKey="actual" name="Actual sales" stroke="var(--chart-actual)" dot={false} strokeWidth={2} />
                    <Line type="monotone" dataKey="estimate" name="Estimated demand" stroke="var(--chart-forecast)" strokeDasharray="5 4" dot={false} strokeWidth={2} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
              {detail.data.forecast.warnings.map((w) => <p key={w} className="small warntext">{w}</p>)}
              {detail.data.forecast.metrics && Object.keys(detail.data.forecast.metrics).length > 0 && (
                <table>
                  <thead><tr><th>Model</th><th>MAE</th><th>RMSE</th><th>WAPE</th></tr></thead>
                  <tbody>{Object.entries(detail.data.forecast.metrics).map(([k, m]) => (
                    <tr key={k} className={k === detail.data.forecast.chosenModel ? 'selected' : ''}>
                      <td>{NAMES[k]}</td><td>{fmt(m.mae)}</td><td>{fmt(m.rmse)}</td><td>{pct(m.wape)}</td></tr>
                  ))}</tbody>
                </table>
              )}
              <p className="small muted">Trained on {detail.data.forecast.trainDays ?? '-'} days, tested on the last {detail.data.forecast.testDays ?? '-'} days. MAE and RMSE are in units per day.</p>
            </div>
          )}
        </State>
      )}
    </>
  );
}
