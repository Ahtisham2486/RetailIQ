import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useApi } from '../hooks/useApi.js';
import { Badge, State, Pager, fmt } from '../components/Ui.jsx';

const EMPTY = { name: '', sku: '', barcode: '', category: 'General', price: '', cost: '', stock: '', minStock: '', leadTimeDays: 7 };
const NUMBERS = ['price', 'cost', 'stock', 'minStock', 'leadTimeDays'];

function stockStatus(product) {
  if (product.stock <= 0) return { text: 'Out of stock', kind: 'bad' };
  if (product.stock <= product.minStock) return { text: 'Reorder now', kind: 'warn' };
  return { text: 'In stock', kind: 'good' };
}

export default function Products() {
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [stockStatusFilter, setStockStatusFilter] = useState('all');
  const [sort, setSort] = useState('name');
  const [form, setForm] = useState(EMPTY);
  const [editing, setEditing] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const [error, setError] = useState('');
  const [importMessage, setImportMessage] = useState('');
  const [importing, setImporting] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [scannerMessage, setScannerMessage] = useState('');
  const videoRef = useRef(null);
  const formRef = useRef(null);
  const streamRef = useRef(null);
  const scanTimerRef = useRef(null);
  const scanningRef = useRef(false);

  const { data: res, error: loadError, loading, reload } = useApi(
    `/products?limit=12&page=${page}&q=${encodeURIComponent(search)}&sort=${sort}${stockStatusFilter === 'all' ? '' : `&stockStatus=${stockStatusFilter}`}`,
    { raw: true },
  );

  useEffect(() => {
    if (!search || loading || !res) return;
    setScannerMessage(res.data.length
      ? `Found ${res.data[0].name} (${res.data[0].sku}).`
      : `No catalog item matches ${search}. You can add it below.`);
  }, [search, loading, res]);

  const onChange = (event) => setForm({ ...form, [event.target.name]: event.target.value });

  const searchCatalog = (value = q) => {
    setPage(1);
    setSearch(value.trim());
  };

  const handleBarcode = (value) => {
    const code = String(value ?? '').trim();
    if (!code) return;
    setQ(code);
    setPage(1);
    setStockStatusFilter('all');
    setSearch(code);
    setScannerMessage(`Looking for barcode ${code}…`);
  };

  const stopCamera = useCallback(() => {
    scanningRef.current = false;
    if (scanTimerRef.current) clearTimeout(scanTimerRef.current);
    scanTimerRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setCameraActive(false);
  }, []);

  useEffect(() => () => {
    scanningRef.current = false;
    if (scanTimerRef.current) clearTimeout(scanTimerRef.current);
    streamRef.current?.getTracks().forEach((track) => track.stop());
  }, []);

  const startCamera = async () => {
    setError('');
    setScannerMessage('');
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setScannerMessage('Camera scanning requires HTTPS or localhost. A USB/Bluetooth scanner still works in the search box.');
      return;
    }
    if (!('BarcodeDetector' in window)) {
      setScannerMessage('This browser does not offer built-in camera barcode scanning. Use a USB/Bluetooth scanner or type the barcode.');
      return;
    }
    try {
      const Detector = window.BarcodeDetector;
      if (typeof Detector.getSupportedFormats !== 'function') {
        setScannerMessage('Camera barcode scanning is unavailable in this browser. Use a USB/Bluetooth scanner or type the barcode.');
        return;
      }
      const available = await Detector.getSupportedFormats();
      const formats = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'qr_code'].filter((format) => available.includes(format));
      if (!formats.length) {
        setScannerMessage('This browser cannot decode common retail barcodes. Use a USB/Bluetooth scanner or type the barcode.');
        return;
      }
      const detector = new Detector({ formats });
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
      streamRef.current = stream;
      if (!videoRef.current) throw new Error('Camera preview is unavailable.');
      videoRef.current.srcObject = stream;
      await videoRef.current.play();
      scanningRef.current = true;
      setCameraActive(true);

      const scan = async () => {
        if (!scanningRef.current || !videoRef.current) return;
        try {
          const codes = await detector.detect(videoRef.current);
          if (codes.length && codes[0].rawValue) {
            stopCamera();
            handleBarcode(codes[0].rawValue);
            return;
          }
          scanTimerRef.current = setTimeout(scan, 250);
        } catch {
          stopCamera();
          setScannerMessage('Could not read the camera frame. Check browser camera permission, or use a USB scanner.');
        }
      };
      scanTimerRef.current = setTimeout(scan, 250);
    } catch (cameraError) {
      stopCamera();
      setScannerMessage(`Camera unavailable: ${cameraError.message}`);
    }
  };

  const onSubmit = async (event) => {
    event.preventDefault();
    setError('');
    const generatedSku = form.name.trim().toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-|-$/g, '') || `ITEM-${Date.now()}`;
    const body = { ...form, sku: editing ? form.sku : (form.sku.trim() || generatedSku) };
    NUMBERS.forEach((key) => { body[key] = form[key] === '' ? undefined : Number(form[key]); });
    if (editing) delete body.stock;
    try {
      await api(editing ? `/products/${editing}` : '/products', { method: editing ? 'PUT' : 'POST', body });
      setForm(EMPTY);
      setEditing(null);
      setFormOpen(false);
      await reload();
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  const edit = (product) => {
    setEditing(product._id);
    setFormOpen(true);
    setForm({ ...EMPTY, ...product, barcode: product.barcode ?? '' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const beginAdd = (barcode = '') => {
    setEditing(null);
    setForm({ ...EMPTY, barcode });
    setFormOpen(true);
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const remove = async (product) => {
    if (!window.confirm(`Delete ${product.name} and its sales history?`)) return;
    try {
      await api(`/products/${product._id}`, { method: 'DELETE' });
      await reload();
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  const importFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setError('');
    setImportMessage('');
    setImporting(true);
    try {
      const result = await api('/products/import', { method: 'POST', body: { csv: await file.text() } });
      setImportMessage(`Created ${result.created}; updated ${result.updated}; ${result.rejected} rejected. Existing stock is unchanged by catalog imports; use Inventory to change on-hand quantities.`);
      if (result.errors?.length) setError(result.errors.slice(0, 8).map((entry) => `Row ${entry.row}: ${entry.reason}`).join(' · '));
      await reload();
    } catch (importError) {
      setError(importError.message);
    } finally {
      setImporting(false);
    }
  };

  const exportFile = async () => {
    setError('');
    try {
      const response = await fetch('/api/products/export.csv', { credentials: 'same-origin' });
      if (!response.ok) throw new Error(`Product export failed (${response.status}).`);
      const fileUrl = URL.createObjectURL(await response.blob());
      const anchor = document.createElement('a');
      anchor.href = fileUrl;
      anchor.download = 'retailiq-products.csv';
      anchor.click();
      URL.revokeObjectURL(fileUrl);
    } catch (exportError) {
      setError(exportError.message);
    }
  };

  return (
    <>
      <section className="ops-page-heading">
        <div>
          <span className="eyebrow">YOUR STORE PRODUCTS</span>
          <h1>Product catalog</h1>
          <p>Manage products, check stock, and add items received from suppliers.</p>
        </div>
        <div className="ops-heading-actions">
          <button type="button" onClick={() => beginAdd()}>+ Add product</button>
          <Link className="button-link" to="/inventory#supplier-import">Import supplier CSV</Link>
          <details className="catalog-more-tools"><summary>More CSV tools</summary><div>
            <button type="button" className="ghost" onClick={exportFile}>Export catalog</button>
            <label className="file-button">{importing ? 'Importing…' : 'Import product list'}
              <input type="file" accept=".csv,text/csv" disabled={importing} onChange={importFile} />
            </label>
          </div></details>
        </div>
      </section>

      <section className="catalog-search card" aria-label="Find a product">
        <div className="catalog-search-copy">
          <strong>Find a product</strong>
          <span>A scanner types the barcode here; press Enter to find the matching item.</span>
        </div>
        <form className="catalog-search-form" onSubmit={(event) => { event.preventDefault(); searchCatalog(); }}>
          <input
            aria-label="Product name, SKU, or barcode"
            autoFocus
            autoComplete="off"
            placeholder="Scan barcode or type name / SKU"
            value={q}
            onChange={(event) => setQ(event.target.value)}
          />
          <button type="submit">Find product</button>
          <button type="button" className="ghost" onClick={cameraActive ? stopCamera : startCamera}>
            {cameraActive ? 'Stop camera' : 'Use camera'}
          </button>
        </form>
        <video ref={videoRef} className={`barcode-preview${cameraActive ? ' visible' : ''}`} muted playsInline />
        {scannerMessage && <p className="small muted scanner-message" role="status">{scannerMessage}</p>}
        <p className="small muted">Recommended: a USB/Bluetooth 1D barcode scanner. It works like a keyboard, is fast at checkout/inventory desks, and does not need camera permission. Camera scanning supports retail barcodes and QR where the browser provides Barcode Detection.</p>
      </section>

      <section className="catalog-toolbar" aria-label="Catalog filters">
        <div className="catalog-filter-group" role="group" aria-label="Filter stock status">
          {[
            ['all', 'All products'],
            ['low', 'Needs reorder'],
            ['out', 'Out of stock'],
          ].map(([value, label]) => (
            <button key={value} type="button" className={`catalog-filter${stockStatusFilter === value ? ' active' : ''}`}
              aria-pressed={stockStatusFilter === value}
              onClick={() => { setStockStatusFilter(value); setPage(1); }}>
              {label}
            </button>
          ))}
        </div>
        <label className="catalog-sort">Sort by
          <select value={sort} onChange={(event) => { setSort(event.target.value); setPage(1); }}>
            <option value="name">Name A–Z</option>
            <option value="newest">Recently added</option>
            <option value="stock">Lowest stock</option>
            <option value="price">Highest price</option>
          </select>
        </label>
      </section>

      <State loading={loading} error={loadError}>
        {res && res.data.length === 0 && (
          <div className="catalog-empty card">
            {search
              ? <><strong>No product found for “{search}”.</strong><span>Check the code, or add it to the catalog so future scans resolve immediately.</span>
                {search.length <= 128 && <button type="button" onClick={() => beginAdd(search)}>Add as new product</button>}</>
              : <><strong>Your product list is empty.</strong><span>Add a product or import supplier stock to get started.</span>
                <button type="button" onClick={() => beginAdd()}>Add first product</button></>}
          </div>
        )}
        {res && res.data.length > 0 && (
          <section className="catalog-list card">
            <div className="catalog-list-heading">
              <div><strong>{res.total.toLocaleString()} {stockStatusFilter === 'all' ? 'products' : stockStatusFilter === 'low' ? 'products need reorder' : 'products out of stock'}</strong>
                <span>{search ? `Matching “${search}”` : 'Stock status compares on-hand quantity with each product’s minimum level.'}</span></div>
              <button type="button" onClick={() => beginAdd()}>+ Add product</button>
            </div>
            <div className="table-scroll">
              <table className="catalog-table">
                <thead><tr><th>Product</th><th>SKU / Barcode</th><th>Price</th><th>On hand</th><th>Stock health</th><th>Supplier lead</th><th>Actions</th></tr></thead>
                <tbody>{res.data.map((product) => {
                  const status = stockStatus(product);
                  return (
                    <tr key={product._id}>
                      <td><strong>{product.name}</strong><span className="table-subtitle">{product.category || 'General'}</span></td>
                      <td><span className="catalog-code">{product.sku}</span><span className="table-subtitle">{product.barcode ? `Barcode ${product.barcode}` : 'No barcode assigned'}</span></td>
                      <td>{fmt(product.price)}</td>
                      <td><strong>{fmt(product.stock)}</strong><span className="table-subtitle">Minimum {fmt(product.minStock)}</span></td>
                      <td><Badge kind={status.kind}>{status.text}</Badge></td>
                      <td>{product.leadTimeDays} days</td>
                      <td className="right"><button className="link" onClick={() => edit(product)}>Edit</button><button className="link danger" onClick={() => remove(product)}>Delete</button></td>
                    </tr>
                  );
                })}</tbody>
              </table>
            </div>
            <Pager page={res.page} limit={res.limit} total={res.total} onChange={setPage} />
          </section>
        )}
      </State>

      {formOpen && <form ref={formRef} onSubmit={onSubmit} className="card formgrid catalog-product-form">
        <div className="catalog-form-heading"><div><span className="eyebrow">PRODUCT MASTER</span><h2>{editing ? 'Edit product details' : 'Add a product'}</h2></div>
          <span className="small muted">Enter the basics. A product code is created automatically if you leave it blank.</span></div>
        <label>Product name<input name="name" value={form.name} onChange={onChange} required /></label>
        <label>Product code (SKU)<input name="sku" value={form.sku} onChange={onChange} placeholder="Optional; generated from the product name" disabled={Boolean(editing)} /></label>
        <label>Selling price<input name="price" type="number" min="0" step="any" value={form.price} onChange={onChange} required /></label>
        {editing
          ? <p className="small muted">On-hand stock: <strong>{fmt(form.stock)}</strong>. Use Inventory for reason-coded stock changes.</p>
          : <label>Quantity in stock<input name="stock" type="number" min="0" step="1" value={form.stock} onChange={onChange} /></label>}
        <details className="catalog-advanced"><summary>Optional product details</summary><div className="formgrid">
          <label>Barcode<input name="barcode" inputMode="text" autoComplete="off" value={form.barcode} onChange={onChange} placeholder="Scan or type barcode" /></label>
          <label>Category<input name="category" value={form.category} onChange={onChange} /></label>
          <label>Unit cost<input name="cost" type="number" min="0" step="any" value={form.cost} onChange={onChange} /></label>
          <label>Low-stock alert quantity<input name="minStock" type="number" min="0" step="1" value={form.minStock} onChange={onChange} /></label>
          <label>Supplier lead time (days)<input name="leadTimeDays" type="number" min="1" step="1" value={form.leadTimeDays} onChange={onChange} /></label>
        </div></details>
        <div className="actions">
          <button>{editing ? 'Save product details' : 'Add product'}</button>
          <button type="button" className="ghost" onClick={() => { setEditing(null); setForm(EMPTY); setFormOpen(false); }}>Cancel</button>
          <Link className="catalog-inventory-link" to="/inventory">Manage stock and adjustments</Link>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
      </form>}
      {importMessage && <p className="success-note" role="status">{importMessage}</p>}
      <p className="small muted catalog-csv-help">Catalog CSV columns: <code>name,sku,price</code> required; <code>barcode,category,cost,stock,min_stock,lead_time_days</code> optional. Existing SKUs update product details without changing stock. Duplicate rows and barcodes assigned to another SKU are rejected; use Inventory for stock changes.</p>
    </>
  );
}
