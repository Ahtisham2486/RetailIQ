import { useState } from 'react';
import { api } from '../api.js';
import { Badge, day, fmt, Pager, State } from '../components/Ui.jsx';
import { useApi } from '../hooks/useApi.js';

const EMPTY_SUPPLIER = { name: '', contactName: '', email: '', phone: '', leadTimeDays: 7, paymentTerms: '' };
const newLine = () => ({ productId: '', quantity: 1, unitCost: '' });
const badgeKind = { draft: 'muted', ordered: 'ai', partially_received: 'warn', received: 'good', cancelled: 'bad' };

export default function Operations() {
  const [orderPage, setOrderPage] = useState(1);
  const suppliers = useApi('/suppliers');
  const products = useApi('/products?limit=100', { raw: true });
  const orders = useApi(`/purchase-orders?page=${orderPage}&limit=10`, { raw: true });
  const [supplierForm, setSupplierForm] = useState(EMPTY_SUPPLIER);
  const [orderForm, setOrderForm] = useState({
    supplierId: '', orderNumber: '', expectedAt: '', notes: '', lines: [newLine()],
  });
  const [received, setReceived] = useState({});
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const refresh = async () => {
    await Promise.all([suppliers.reload(), products.reload(), orders.reload()]);
  };

  const onSupplierSubmit = async (event) => {
    event.preventDefault();
    setError('');
    setNotice('');
    try {
      await api('/suppliers', { method: 'POST', body: supplierForm });
      setSupplierForm(EMPTY_SUPPLIER);
      setNotice('Supplier saved. It is available for purchase orders.');
      await suppliers.reload();
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  const updateLine = (index, field, value) => {
    setOrderForm((current) => ({
      ...current,
      lines: current.lines.map((line, row) => row === index ? { ...line, [field]: value } : line),
    }));
  };

  const onOrderSubmit = async (event) => {
    event.preventDefault();
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const order = await api('/purchase-orders', {
        method: 'POST',
        body: {
          ...orderForm,
          lines: orderForm.lines.map((line) => ({
            productId: line.productId,
            quantity: Number(line.quantity),
            unitCost: line.unitCost === '' ? undefined : Number(line.unitCost),
          })),
        },
      });
      setOrderForm({
        supplierId: orderForm.supplierId,
        orderNumber: '',
        expectedAt: '',
        notes: '',
        lines: [newLine()],
      });
      setNotice(`Draft ${order.orderNumber} created. Mark it ordered after the supplier confirms.`);
      await orders.reload();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  };

  const orderAction = async (order, action) => {
    if (action === 'cancel' && !window.confirm(`Cancel purchase order ${order.orderNumber}?`)) return;
    setError('');
    setNotice('');
    setBusy(true);
    try {
      await api(`/purchase-orders/${order._id}/${action}`, { method: 'POST', body: action === 'receive' ? {
        receipts: order.lines.flatMap((line) => {
          const quantity = Number(received[`${order._id}:${line._id}`] ?? 0);
          return quantity > 0 ? [{ lineId: line._id, quantity }] : [];
        }),
      } : {} });
      if (action === 'receive') {
        setReceived((current) => Object.fromEntries(Object.entries(current).filter(([key]) => !key.startsWith(`${order._id}:`))));
      }
      setNotice(action === 'receive' ? 'Receipt saved and on-hand stock updated.' : `Purchase order ${action === 'order' ? 'marked as ordered' : 'cancelled'}.`);
      await refresh();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  };

  const supplierName = (supplier) => typeof supplier === 'object' ? supplier?.name : 'Supplier';
  const productList = products.data?.data ?? [];

  return (
    <div className="operations-page">
      <section className="ops-page-heading">
        <div>
          <span className="eyebrow">PROCUREMENT / INBOUND STOCK</span>
          <h1>Purchasing</h1>
          <p>Keep supplier details, expected deliveries and received quantities tied to your live catalog.</p>
        </div>
        <div className="ops-header-stats">
          <span><strong>{suppliers.data?.length ?? 0}</strong> suppliers</span>
          <span><strong>{orders.data?.total ?? 0}</strong> purchase orders</span>
        </div>
      </section>

      {error && <p className="error ops-alert" role="alert">{error}</p>}
      {notice && <p className="success-note" role="status">{notice}</p>}

      <section className="operations-forms">
        <form className="dashboard-panel operations-form" onSubmit={onSupplierSubmit}>
          <div className="panel-heading"><div><span className="eyebrow">VENDOR DIRECTORY</span><h2>Add a supplier</h2></div></div>
          <div className="ops-form-grid">
            <label>Supplier name<input required value={supplierForm.name} onChange={(e) => setSupplierForm({ ...supplierForm, name: e.target.value })} /></label>
            <label>Contact name<input value={supplierForm.contactName} onChange={(e) => setSupplierForm({ ...supplierForm, contactName: e.target.value })} /></label>
            <label>Email<input type="email" value={supplierForm.email} onChange={(e) => setSupplierForm({ ...supplierForm, email: e.target.value })} /></label>
            <label>Phone<input value={supplierForm.phone} onChange={(e) => setSupplierForm({ ...supplierForm, phone: e.target.value })} /></label>
            <label>Typical lead time (days)<input type="number" min="1" value={supplierForm.leadTimeDays} onChange={(e) => setSupplierForm({ ...supplierForm, leadTimeDays: Number(e.target.value) })} /></label>
            <label>Payment terms<input placeholder="e.g. Net 30" value={supplierForm.paymentTerms} onChange={(e) => setSupplierForm({ ...supplierForm, paymentTerms: e.target.value })} /></label>
          </div>
          <button disabled={busy}>Save supplier</button>
          <State loading={suppliers.loading} error={suppliers.error}>
            {suppliers.data?.length > 0 && (
              <div className="supplier-chips">{suppliers.data.map((supplier) => (
                <span key={supplier._id}><strong>{supplier.name}</strong>{supplier.leadTimeDays}d lead{supplier.phone ? ` · ${supplier.phone}` : ''}</span>
              ))}</div>
            )}
          </State>
        </form>

        <form className="dashboard-panel operations-form" onSubmit={onOrderSubmit}>
          <div className="panel-heading"><div><span className="eyebrow">REPLENISHMENT</span><h2>Create purchase order</h2></div><span className="badge muted">Draft first</span></div>
          <div className="ops-form-grid">
            <label>Supplier<select required value={orderForm.supplierId} onChange={(e) => setOrderForm({ ...orderForm, supplierId: e.target.value })}>
              <option value="">Choose a supplier</option>
              {suppliers.data?.map((supplier) => <option key={supplier._id} value={supplier._id}>{supplier.name}</option>)}
            </select></label>
            <label>Order number<input placeholder="Generated if blank" value={orderForm.orderNumber} onChange={(e) => setOrderForm({ ...orderForm, orderNumber: e.target.value })} /></label>
            <label>Expected arrival<input type="date" value={orderForm.expectedAt} onChange={(e) => setOrderForm({ ...orderForm, expectedAt: e.target.value })} /></label>
          </div>
          <div className="order-lines">
            {orderForm.lines.map((line, index) => {
              const selected = productList.find((product) => product._id === line.productId);
              return (
                <div className="order-line" key={index}>
                  <label>Product<select required value={line.productId} onChange={(e) => updateLine(index, 'productId', e.target.value)}>
                    <option value="">Choose SKU</option>
                    {productList.map((product) => <option key={product._id} value={product._id}>{product.name} · {product.sku} · on hand {product.stock}</option>)}
                  </select></label>
                  <label>Qty<input required type="number" min="1" step="1" value={line.quantity} onChange={(e) => updateLine(index, 'quantity', e.target.value)} /></label>
                  <label>Unit cost<input type="number" min="0" step="any" placeholder={selected ? String(selected.cost) : 'Product cost'} value={line.unitCost} onChange={(e) => updateLine(index, 'unitCost', e.target.value)} /></label>
                  <button type="button" className="icon-remove" aria-label="Remove order line" disabled={orderForm.lines.length === 1} onClick={() => setOrderForm({ ...orderForm, lines: orderForm.lines.filter((_, row) => row !== index) })}>×</button>
                </div>
              );
            })}
          </div>
          <div className="actions">
            <button type="button" className="ghost" onClick={() => setOrderForm({ ...orderForm, lines: [...orderForm.lines, newLine()] })} disabled={orderForm.lines.length >= 30}>Add line</button>
            <button disabled={busy || !suppliers.data?.length || !productList.length}>{busy ? 'Saving…' : 'Save draft purchase order'}</button>
          </div>
          {!suppliers.data?.length && <p className="small muted">Add a supplier before creating your first order.</p>}
          {!productList.length && <p className="small muted">Add products to the catalog before adding them to an order.</p>}
        </form>
      </section>

      <section className="dashboard-panel purchase-orders-panel">
        <div className="panel-heading"><div><span className="eyebrow">INBOUND STOCK CONTROL</span><h2>Purchase orders</h2></div><span className="small muted">Create → Order → Receive</span></div>
        <State loading={orders.loading} error={orders.error}>
          {orders.data?.data?.length ? (
            <div className="purchase-order-list">
              {orders.data.data.map((order) => {
                const value = order.lines.reduce((sum, line) => sum + line.quantity * line.unitCost, 0);
                return (
                  <article className="purchase-order" key={order._id}>
                    <div className="purchase-order-head">
                      <div><strong>{order.orderNumber}</strong><span>{supplierName(order.supplier)} · {order.expectedAt ? `Expected ${day(order.expectedAt)}` : 'No ETA'}</span></div>
                      <div className="purchase-order-meta"><Badge kind={badgeKind[order.status] ?? 'muted'}>{order.status.replace('_', ' ')}</Badge><strong>₹{fmt(value)}</strong></div>
                    </div>
                    <div className="table-scroll">
                      <table><thead><tr><th>Product / SKU</th><th>Ordered</th><th>Received</th><th>Outstanding</th><th>Unit cost</th></tr></thead>
                        <tbody>{order.lines.map((line) => (
                          <tr key={line._id}>
                            <td>{line.name}<span className="table-subtitle">{line.sku}</span></td>
                            <td>{line.quantity}</td><td>{line.receivedQuantity}</td><td>{line.quantity - line.receivedQuantity}</td><td>₹{fmt(line.unitCost)}</td>
                          </tr>
                        ))}</tbody>
                      </table>
                    </div>
                    {['ordered', 'partially_received'].includes(order.status) && (
                      <div className="receive-lines">
                        {order.lines.filter((line) => line.quantity > line.receivedQuantity).map((line) => {
                          const key = `${order._id}:${line._id}`;
                          return <label key={key}>{line.sku} receive<input type="number" min="0" max={line.quantity - line.receivedQuantity} step="1" placeholder={`up to ${line.quantity - line.receivedQuantity}`} value={received[key] ?? ''} onChange={(e) => setReceived({ ...received, [key]: e.target.value })} /></label>;
                        })}
                        <button disabled={busy || !order.lines.some((line) => Number(received[`${order._id}:${line._id}`]) > 0)} onClick={() => orderAction(order, 'receive')}>Record receipt</button>
                      </div>
                    )}
                    <div className="actions order-actions">
                      {order.status === 'draft' && <button disabled={busy} onClick={() => orderAction(order, 'order')}>Mark ordered</button>}
                      {['draft', 'ordered', 'partially_received'].includes(order.status) && <button className="ghost" disabled={busy} onClick={() => orderAction(order, 'cancel')}>Cancel order</button>}
                    </div>
                  </article>
                );
              })}
            </div>
          ) : <p className="chart-empty">No purchase orders yet. Add a supplier and create a draft to begin.</p>}
          {orders.data && <Pager page={orders.data.page} limit={orders.data.limit} total={orders.data.total} onChange={setOrderPage} />}
        </State>
      </section>
    </div>
  );
}
