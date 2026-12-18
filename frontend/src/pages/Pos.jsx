import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { calculateBillingTotals } from '../billing.js';
import { State, fmt } from '../components/Ui.jsx';
import { useApi } from '../hooks/useApi.js';

const GST_RATES = [0, 5, 12, 18, 28];
const money = (value) => `₹${fmt(value)}`;

function newKey() {
  return globalThis.crypto.randomUUID();
}

export default function Pos() {
  const navigate = useNavigate();
  const searchInput = useRef(null);
  const idempotency = useRef(null);
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [cart, setCart] = useState([]);
  const [taxMode, setTaxMode] = useState('exclusive');
  const [billDiscount, setBillDiscount] = useState('0');
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [amountReceived, setAmountReceived] = useState('0');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [searchError, setSearchError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    const timeout = setTimeout(() => setDebouncedQuery(query.trim()), 250);
    return () => clearTimeout(timeout);
  }, [query]);

  const searchPath = debouncedQuery
    ? `/products?limit=20&q=${encodeURIComponent(debouncedQuery)}`
    : null;
  const search = useApi(searchPath, { raw: true });
  const products = search.data?.data ?? [];
  const totals = useMemo(
    () => calculateBillingTotals(cart, taxMode, billDiscount),
    [cart, taxMode, billDiscount]
  );
  const tendered = paymentMethod === 'cash' ? Number(amountReceived) : totals.valid ? totals.total : 0;
  const change = totals.valid && Number.isFinite(tendered) ? Math.max(0, tendered - totals.total) : 0;
  const insufficientStock = cart.some((line) => line.quantity > line.product.stock);

  const addProduct = (product) => {
    setError('');
    setSearchError('');
    if (product.stock < 1) {
      setSearchError(`${product.name} is out of stock.`);
      return;
    }
    const existing = cart.find((line) => line.product._id === product._id);
    if (existing && existing.quantity >= product.stock) {
      setSearchError(`Only ${product.stock} units of ${product.name} are available.`);
      return;
    }
    setCart((current) => {
      const currentLine = current.find((line) => line.product._id === product._id);
      if (currentLine) {
        return current.map((line) => line.product._id === product._id
          ? { ...line, quantity: line.quantity + 1 }
          : line);
      }
      return [...current, { product, quantity: 1, discountAmount: '0', taxRate: 0 }];
    });
    setNotice(`${product.name} added to cart.`);
    setQuery('');
    setDebouncedQuery('');
    searchInput.current?.focus();
  };

  const scanOrSearch = async (event) => {
    if (event.key !== 'Enter' || !query.trim()) return;
    event.preventDefault();
    setSearchError('');
    try {
      const result = await api(`/products?limit=20&q=${encodeURIComponent(query.trim())}`);
      const exact = result.find((product) =>
        product.barcode?.toLowerCase() === query.trim().toLowerCase() ||
        product.sku?.toLowerCase() === query.trim().toLowerCase()
      );
      if (exact) addProduct(exact);
      else if (!result.length) setSearchError('No matching product found. Search by name, SKU, or barcode.');
      else setDebouncedQuery(query.trim());
    } catch (requestError) {
      setSearchError(requestError.message);
    }
  };

  const updateLine = (productId, changes) => {
    setCart((current) => current.map((line) =>
      line.product._id === productId ? { ...line, ...changes } : line
    ));
  };

  const submitCheckout = async (event) => {
    event.preventDefault();
    setError('');
    setNotice('');
    if (!cart.length) return setError('Add at least one product before checkout.');
    if (!totals.valid) return setError(totals.error);
    if (insufficientStock) return setError('One or more quantities exceed available stock.');
    const received = paymentMethod === 'cash' ? Number(amountReceived) : totals.total;
    if (!Number.isFinite(received) || received < totals.total) {
      return setError('Amount received must cover the invoice total.');
    }
    const body = {
      items: cart.map((line) => ({
        productId: line.product._id,
        quantity: Number(line.quantity),
        discountAmount: Number(line.discountAmount || 0),
        taxRate: Number(line.taxRate),
      })),
      taxMode,
      paymentMethod,
      amountReceived: received,
      billDiscount: Number(billDiscount || 0),
      customerName: customerName.trim(),
      customerPhone: customerPhone.trim(),
    };
    const fingerprint = JSON.stringify(body);
    if (idempotency.current?.fingerprint !== fingerprint) {
      idempotency.current = { fingerprint, key: newKey() };
    }

    setBusy(true);
    try {
      const invoice = await api('/billing/checkout', {
        method: 'POST',
        body,
        headers: { 'Idempotency-Key': idempotency.current.key },
      });
      idempotency.current = null;
      navigate(`/invoices/${invoice._id}`);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="pos-page">
      <header className="pos-heading">
        <div>
          <span className="eyebrow">POINT OF SALE / CHECKOUT</span>
          <h1>New invoice</h1>
          <p>Scan a barcode or search your catalog. Prices, GST, stock, and totals are verified by the server.</p>
        </div>
        <Link className="button-link" to="/invoices">Invoice history <span aria-hidden="true">→</span></Link>
      </header>

      <div className="pos-layout">
        <section className="pos-catalog card" aria-label="Product catalog search">
          <div className="pos-section-heading">
            <div><span className="eyebrow">CATALOG</span><h2>Find products</h2></div>
            <span className="small muted">Name · SKU · barcode</span>
          </div>
          <label className="pos-search">
            <span aria-hidden="true">⌕</span>
            <input
              ref={searchInput}
              autoFocus
              value={query}
              onChange={(event) => { setQuery(event.target.value); setSearchError(''); setNotice(''); }}
              onKeyDown={scanOrSearch}
              placeholder="Search or scan a barcode…"
              aria-label="Search products by name, SKU, or barcode"
            />
            {query && <button type="button" className="ghost" onClick={() => { setQuery(''); setDebouncedQuery(''); }}>Clear</button>}
          </label>
          <p className="small muted scanner-note">Barcode scanners that type into the focused field and press Enter are supported.</p>
          {searchError && <p className="error" role="alert">{searchError}</p>}
          {notice && <p className="success-note" role="status">{notice}</p>}
          <State loading={search.loading} error={search.error}>
            {debouncedQuery ? (
              products.length ? (
                <div className="pos-product-list">
                  {products.map((product) => (
                    <article className="pos-product" key={product._id}>
                      <div>
                        <strong>{product.name}</strong>
                        <span className="small muted">{product.sku}{product.barcode ? ` · ${product.barcode}` : ''}</span>
                      </div>
                      <div className="pos-product-meta">
                        <strong>{money(product.price)}</strong>
                        <span className={product.stock > 0 ? 'small muted' : 'small badtext'}>
                          {product.stock} in stock
                        </span>
                      </div>
                      <button type="button" disabled={product.stock < 1} onClick={() => addProduct(product)}>
                        Add
                      </button>
                    </article>
                  ))}
                </div>
              ) : <p className="pos-empty">No catalog matches. Check the name, SKU, or barcode.</p>
            ) : (
              <div className="pos-search-empty">
                <span aria-hidden="true">⌕</span>
                <strong>Search your catalog</strong>
                <p>Matching products will show their live stock and selling price.</p>
              </div>
            )}
          </State>
        </section>

        <form className="pos-cart card" onSubmit={submitCheckout}>
          <div className="pos-section-heading">
            <div><span className="eyebrow">CURRENT SALE</span><h2>Cart <span className="cart-count">{cart.length}</span></h2></div>
            {cart.length > 0 && <button type="button" className="ghost" onClick={() => { setCart([]); idempotency.current = null; }}>Clear cart</button>}
          </div>
          {cart.length ? (
            <div className="pos-cart-list">
              {cart.map((line) => (
                <article className="pos-cart-item" key={line.product._id}>
                  <div className="pos-cart-item-heading">
                    <div><strong>{line.product.name}</strong><span className="small muted">{line.product.sku} · {money(line.product.price)} each</span></div>
                    <button type="button" className="text-button" aria-label={`Remove ${line.product.name}`} onClick={() => setCart((current) => current.filter((item) => item.product._id !== line.product._id))}>Remove</button>
                  </div>
                  <div className="pos-line-fields">
                    <label>Qty
                      <input type="number" min="1" max={line.product.stock} step="1" value={line.quantity} onChange={(event) => updateLine(line.product._id, { quantity: Number(event.target.value) })} />
                    </label>
                    <label>Item discount ₹
                      <input type="number" min="0" step="0.01" value={line.discountAmount} onChange={(event) => updateLine(line.product._id, { discountAmount: event.target.value })} />
                    </label>
                    <label>GST rate
                      <select value={line.taxRate} onChange={(event) => updateLine(line.product._id, { taxRate: Number(event.target.value) })}>
                        {GST_RATES.map((rate) => <option value={rate} key={rate}>{rate}%</option>)}
                      </select>
                    </label>
                    <strong className="pos-line-total">
                      {totals.valid ? money(totals.lines.find((item) => item.product._id === line.product._id)?.total ?? 0) : '—'}
                    </strong>
                  </div>
                  <span className="small muted">Available stock: {line.product.stock}</span>
                </article>
              ))}
            </div>
          ) : <div className="pos-cart-empty"><strong>Your cart is empty</strong><p>Search for a product or scan its barcode to begin.</p></div>}

          <div className="pos-checkout-options">
            <div className="pos-two-fields">
              <label>Pricing mode
                <select value={taxMode} onChange={(event) => setTaxMode(event.target.value)}>
                  <option value="exclusive">GST added to price</option>
                  <option value="inclusive">Price includes GST</option>
                </select>
              </label>
              <label>Bill discount ₹
                <input type="number" min="0" step="0.01" value={billDiscount} onChange={(event) => setBillDiscount(event.target.value)} />
              </label>
            </div>
            <div className="pos-two-fields">
              <label>Customer name <span className="muted">(optional)</span>
                <input maxLength="150" value={customerName} onChange={(event) => setCustomerName(event.target.value)} placeholder="Walk-in customer" />
              </label>
              <label>Phone <span className="muted">(optional)</span>
                <input maxLength="32" value={customerPhone} onChange={(event) => setCustomerPhone(event.target.value)} placeholder="Customer phone" />
              </label>
            </div>
            <div className="pos-two-fields">
              <label>Payment method
                <select value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)}>
                  <option value="cash">Cash</option><option value="upi">UPI</option>
                  <option value="card">Card</option><option value="other">Other</option>
                </select>
              </label>
              <label>Amount received ₹
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={paymentMethod === 'cash' ? amountReceived : totals.valid ? totals.total : '0'}
                  readOnly={paymentMethod !== 'cash'}
                  onChange={(event) => setAmountReceived(event.target.value)}
                />
              </label>
            </div>
          </div>

          <div className="pos-totals" aria-live="polite">
            <div><span>Subtotal</span><strong>{totals.valid ? money(totals.subtotal) : '—'}</strong></div>
            <div><span>Discount</span><strong>− {totals.valid ? money(totals.discountTotal) : '—'}</strong></div>
            <div><span>GST</span><strong>{totals.valid ? money(totals.taxAmount) : '—'}</strong></div>
            <div className="pos-grand-total"><span>Total due</span><strong>{totals.valid ? money(totals.total) : '—'}</strong></div>
            <div><span>Change</span><strong>{money(change)}</strong></div>
          </div>
          {error && <p className="error" role="alert">{error}</p>}
          {totals.valid === false && cart.length > 0 && <p className="error" role="alert">{totals.error}</p>}
          {insufficientStock && <p className="error" role="alert">Cart quantity is above available stock.</p>}
          <p className="small muted payment-note">Payment method is recorded for the invoice; this does not charge a payment gateway.</p>
          <button className="pos-checkout-button" type="submit" disabled={busy || !cart.length || !totals.valid || insufficientStock}>
            {busy ? 'Completing checkout…' : `Complete checkout · ${totals.valid ? money(totals.total) : '—'}`}
          </button>
        </form>
      </div>
    </div>
  );
}
