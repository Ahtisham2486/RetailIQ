import { useState } from 'react';
import { api } from '../api.js';
import { useApi } from '../hooks/useApi.js';
import { State, Badge, riskKind, fmt, day } from '../components/Ui.jsx';

export default function Inventory() {
  const [tab, setTab] = useState('risk');
  const [movementPage, setMovementPage] = useState(1);
  const [adjustment, setAdjustment] = useState({ productId: '', quantityDelta: '', reason: 'count_correction', notes: '' });
  const [adjustmentError, setAdjustmentError] = useState('');
  const [adjustmentNotice, setAdjustmentNotice] = useState('');
  const [stockCsv, setStockCsv] = useState(''); const [stockFileName, setStockFileName] = useState(''); const [stockPreview, setStockPreview] = useState(null); const [stockMessage, setStockMessage] = useState(''); const [stockError, setStockError] = useState(''); const [stockResultErrors, setStockResultErrors] = useState([]); const [stockBusy, setStockBusy] = useState(false);
  const products = useApi('/products?limit=100', { raw: true });
  const movements = useApi(`/inventory/movements?page=${movementPage}&limit=20`, { raw: true });
  const risks = useApi('/inventory/risks');
  const slow = useApi('/inventory/slow-moving');

  const saveAdjustment = async (event) => {
    event.preventDefault();
    setAdjustmentError('');
    setAdjustmentNotice('');
    try {
      await api('/inventory/adjustments', { method: 'POST', body: {
        ...adjustment,
        quantityDelta: Number(adjustment.quantityDelta),
      } });
      setAdjustment({ ...adjustment, quantityDelta: '', notes: '' });
      setAdjustmentNotice('Stock updated. The reason and before/after quantities are now in the movement ledger.');
      await Promise.all([products.reload(), movements.reload(), risks.reload(), slow.reload()]);
    } catch (error) {
      setAdjustmentError(error.message);
    }
  };

  const productList = products.data?.data ?? [];
  const stockFile = async event => { const file = event.target.files?.[0]; event.target.value = ''; setStockPreview(null); setStockError(''); setStockMessage(''); if (!file) return; if (!file.name.endsWith('.csv') || file.size > 10 * 1024 * 1024) { setStockError('Choose a CSV file up to 10 MB.'); return; } setStockFileName(file.name); setStockCsv(await file.text()); };
  const previewStock = async () => { setStockBusy(true); setStockError(''); try { setStockPreview(await api('/inventory/import/preview', { method: 'POST', body: { csv: stockCsv, fileName: stockFileName } })); } catch (e) { setStockError(e.message); } finally { setStockBusy(false); } };
  const importStock = async () => { setStockBusy(true); setStockError(''); try { const result = await api('/inventory/import', { method: 'POST', body: { csv: stockCsv, fileName: stockFileName } }); setStockMessage(`Imported ${result.imported} rows; skipped ${result.rejected}.`); setStockResultErrors(result.errors ?? []); setStockPreview(null); await Promise.all([products.reload(), movements.reload(), risks.reload(), slow.reload()]); } catch (e) { setStockError(e.message); } finally { setStockBusy(false); } };
  const downloadErrors = errors => { const csv = ['row,reason', ...errors.map(e => `${e.row},"${String(e.reason).replaceAll('"', '""')}"`)].join('\r\n'); const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); const a = document.createElement('a'); a.href = url; a.download = 'supplier-import-errors.csv'; a.click(); URL.revokeObjectURL(url); };

  return (
    <div className="inventory-page">
      <section className="ops-page-heading">
        <div><span className="eyebrow">STOCK CONTROL / REPLENISHMENT SIGNALS</span><h1>Inventory</h1>
          <p>Adjust on-hand quantities with an audit reason, and track every opening, receipt and correction in the movement ledger.</p></div>
      </section>
      <section id="supplier-import" className="dashboard-panel">
        <div className="panel-heading"><div><span className="eyebrow">SUPPLIER STOCK RECEIPT</span><h2>Import supplier CSV</h2></div><a href="/sample-data/supplier_inventory.csv" download>Sample dataset</a></div>
        <p className="small muted">Required columns: product_name, sku, purchase_price, selling_price, quantity. Optional: barcode, category, supplier, date, reorder_level. Existing SKU/barcode receives stock; unmatched products are created. The sample inventory is sized for the linked historical sales file; import it first, and do not also import the product-catalog alternative.</p>
        <input type="file" accept=".csv,text/csv" disabled={stockBusy} onChange={stockFile} />
        <button disabled={!stockCsv || stockBusy} onClick={previewStock}>Preview import</button>
        {stockError && <p className="error" role="alert">{stockError}</p>}{stockMessage && <p className="success-note" role="status">{stockMessage}</p>}
        {stockResultErrors.length > 0 && <button className="ghost" onClick={() => downloadErrors(stockResultErrors)}>Download skipped row report</button>}
        {stockPreview && <div><p>{stockPreview.total} rows: {stockPreview.validCount} valid, {stockPreview.invalidCount} skipped</p>{stockPreview.previousImport && <p className="error">This file was already imported.</p>}
          <div className="table-scroll"><table><thead><tr><th>Product</th><th>SKU</th><th>Qty</th><th>Action</th></tr></thead><tbody>{stockPreview.sample.map((r, i) => <tr key={i}><td>{r.name}</td><td>{r.sku}</td><td>{r.quantity}</td><td>{r.action}</td></tr>)}</tbody></table></div>
          {stockPreview.errors.length > 0 && <button className="ghost" onClick={() => downloadErrors(stockPreview.errors)}>Download row errors</button>}
          <button disabled={stockBusy || !stockPreview.validCount || Boolean(stockPreview.previousImport)} onClick={importStock}>Import valid rows</button>
        </div>}
      </section>
      <div className="tabs">
        <button className={tab === 'risk' ? 'active' : ''} onClick={() => setTab('risk')}>Stock-out risk</button>
        <button className={tab === 'slow' ? 'active' : ''} onClick={() => setTab('slow')}>Slow-moving and dead stock</button>
        <button className={tab === 'adjust' ? 'active' : ''} onClick={() => setTab('adjust')}>Adjust stock</button>
        <button className={tab === 'movements' ? 'active' : ''} onClick={() => setTab('movements')}>Movement history</button>
      </div>

      {tab === 'adjust' && (
        <section className="dashboard-panel stock-adjust-panel">
          <div className="panel-heading"><div><span className="eyebrow">REASON-CODED STOCK EVENT</span><h2>Adjust on-hand stock</h2></div></div>
          <p className="small muted">Enter a positive quantity to add stock or a negative quantity to remove it. Stock cannot go below zero.</p>
          <form className="stock-adjust-form" onSubmit={saveAdjustment}>
            <label>Product / SKU<select required value={adjustment.productId} onChange={(event) => setAdjustment({ ...adjustment, productId: event.target.value })}>
              <option value="">Choose a product</option>
              {productList.map((product) => <option key={product._id} value={product._id}>{product.name} · {product.sku} · {product.stock} on hand</option>)}
            </select></label>
            <label>Quantity change<input required type="number" step="1" value={adjustment.quantityDelta} onChange={(event) => setAdjustment({ ...adjustment, quantityDelta: event.target.value })} placeholder="e.g. -2 or 12" /></label>
            <label>Reason<select value={adjustment.reason} onChange={(event) => setAdjustment({ ...adjustment, reason: event.target.value })}>
              <option value="count_correction">Physical count correction</option><option value="damaged">Damaged</option>
              <option value="lost">Lost / shrinkage</option><option value="return">Customer return</option><option value="other">Other</option>
            </select></label>
            <label>Notes{adjustment.reason === 'other' && <span className="small muted">Required for Other</span>}<input value={adjustment.notes} onChange={(event) => setAdjustment({ ...adjustment, notes: event.target.value })} placeholder="Optional note or reference" required={adjustment.reason === 'other'} /></label>
            <button disabled={!productList.length}>Save adjustment</button>
          </form>
          {adjustmentError && <p className="error" role="alert">{adjustmentError}</p>}
          {adjustmentNotice && <p className="success-note" role="status">{adjustmentNotice}</p>}
          {products.error && <p className="error" role="alert">{products.error}</p>}
        </section>
      )}

      {tab === 'movements' && (
        <section className="dashboard-panel">
          <div className="panel-heading"><div><span className="eyebrow">AUDIT TRAIL</span><h2>Stock movement history</h2></div></div>
          <State loading={movements.loading} error={movements.error}>
            {movements.data?.data?.length ? <>
              <div className="table-scroll"><table><thead><tr><th>When</th><th>Product</th><th>Event</th><th>Change</th><th>Before → After</th><th>Reason / reference</th></tr></thead>
                <tbody>{movements.data.data.map((movement) => (
                  <tr key={movement._id}>
                    <td>{day(movement.createdAt)}</td>
                    <td>{movement.product?.name ?? movement.sku}<span className="table-subtitle">{movement.sku}</span></td>
                    <td><Badge kind={movement.type === 'receipt' ? 'good' : movement.type === 'adjustment' ? 'warn' : 'muted'}>{movement.type}</Badge></td>
                    <td className={movement.quantityDelta < 0 ? 'badtext' : 'goodtext'}>{movement.quantityDelta > 0 ? '+' : ''}{movement.quantityDelta}</td>
                    <td>{movement.quantityBefore} → {movement.quantityAfter}</td>
                    <td>{movement.reason}{movement.reference && <span className="table-subtitle">{movement.reference}</span>}</td>
                  </tr>
                ))}</tbody>
              </table></div>
              <Pager page={movements.data.page} limit={movements.data.limit} total={movements.data.total} onChange={setMovementPage} />
            </> : <p className="chart-empty">No stock movements yet. New product stock, adjustments and supplier receipts will appear here.</p>}
          </State>
        </section>
      )}

      {tab === 'risk' && (
        <State loading={risks.loading} error={risks.error}>
          {risks.data && (
            <div className="card">
              <p className="muted small">As of {day(risks.data.asOf)}. Risk compares days of stock left with the supplier lead time. These are estimates, not guarantees.</p>
              {risks.data.items.length === 0 ? <p className="muted">No products yet.</p> : (
                <table>
                  <thead><tr><th>Product</th><th>Stock</th><th>Avg/day (30d)</th><th>Days left</th><th>Lead time</th><th>Predicted risk</th><th>Suggested reorder</th></tr></thead>
                  <tbody>{risks.data.items.map((r) => (
                    <tr key={r.id}>
                      <td>{r.name}<div className="small muted">{r.sku}</div></td>
                      <td>{r.stock}</td><td>{fmt(r.avgDaily)}</td><td>{fmt(r.daysLeft)}</td><td>{r.leadTimeDays} d</td>
                      <td><Badge kind={riskKind[r.risk]}>{r.risk}</Badge></td>
                      <td title={`Reorder point ${r.reorder.reorderPoint}, safety stock ${r.reorder.safetyStock}`}>
                        {r.reorder.suggestedQty > 0 ? `about ${r.reorder.suggestedQty}` : '-'}
                        <div className="small muted">based on {r.reorder.assumptions.demandSource}</div>
                      </td>
                    </tr>
                  ))}</tbody>
                </table>
              )}
              <details>
                <summary>How the reorder suggestion works</summary>
                <pre>{`safety stock  = 1.65 x daily sales spread x sqrt(lead time)
reorder point = daily demand x lead time + safety stock
suggested qty = daily demand x (lead time + 7 review days) + safety stock - current stock`}</pre>
                <p className="small muted">Decision support only. Daily demand uses the ML forecast when one exists, otherwise the last 30 days average.</p>
              </details>
            </div>
          )}
        </State>
      )}

      {tab === 'slow' && (
        <State loading={slow.loading} error={slow.error}>
          {slow.data && (
            <div className="card">
              <p>Money tied up in slow or dead stock: <strong>{fmt(slow.data.totalValueTied)}</strong></p>
              {slow.data.items.length === 0 ? <p className="muted">No slow-moving products found.</p> : (
                <table>
                  <thead><tr><th>Product</th><th>Status</th><th>Stock</th><th>Sold last 30d</th><th>Sold previous 30d</th><th>Value tied up</th></tr></thead>
                  <tbody>{slow.data.items.map((r) => (
                    <tr key={r.id}><td>{r.name}</td>
                      <td><Badge kind={r.status === 'dead' ? 'bad' : 'warn'}>{r.status === 'dead' ? 'Dead stock' : 'Slow'}</Badge></td>
                      <td>{r.stock}</td><td>{r.sold30}</td><td>{r.soldPrev30}</td><td>{fmt(r.inventoryValue)}</td></tr>
                  ))}</tbody>
                </table>
              )}
              <p className="small muted">Dead = no sales in 90 days. Slow = under 10% of stock sold in 30 days, or sales fell by more than half.</p>
            </div>
          )}
        </State>
      )}
    </div>
  );
}
