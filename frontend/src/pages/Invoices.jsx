import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge, day, fmt, Pager, State } from '../components/Ui.jsx';
import { useApi } from '../hooks/useApi.js';

const money = (value) => `₹${fmt(value)}`;

export default function Invoices() {
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState({ q: '', status: '', from: '', to: '' });
  const query = new URLSearchParams({ page: String(page), limit: '10' });
  Object.entries(filters).forEach(([key, value]) => { if (value) query.set(key, value); });
  const invoices = useApi(`/billing/invoices?${query}`, { raw: true });

  const updateFilter = (key, value) => {
    setPage(1);
    setFilters((current) => ({ ...current, [key]: value }));
  };

  return (
    <div className="invoice-history">
      <header className="invoice-page-heading">
        <div><span className="eyebrow">BILLING / AUDIT TRAIL</span><h1>Invoice history</h1><p>Search, review, print, or void issued invoices. Voided invoices remain in the audit trail.</p></div>
        <Link className="button-link" to="/pos">New checkout <span aria-hidden="true">→</span></Link>
      </header>

      <form className="invoice-filters card" onSubmit={(event) => event.preventDefault()}>
        <label>Search
          <input value={filters.q} onChange={(event) => updateFilter('q', event.target.value)} placeholder="Invoice, customer, or phone" />
        </label>
        <label>Status
          <select value={filters.status} onChange={(event) => updateFilter('status', event.target.value)}>
            <option value="">All statuses</option><option value="issued">Issued</option><option value="voided">Voided</option>
          </select>
        </label>
        <label>From
          <input type="date" value={filters.from} onChange={(event) => updateFilter('from', event.target.value)} />
        </label>
        <label>To
          <input type="date" value={filters.to} onChange={(event) => updateFilter('to', event.target.value)} />
        </label>
        <button type="button" className="ghost" onClick={() => { setFilters({ q: '', status: '', from: '', to: '' }); setPage(1); }}>Clear filters</button>
      </form>

      <div className="card invoice-list-card">
        <State loading={invoices.loading} error={invoices.error}>
          {invoices.data?.data?.length ? (
            <>
              <div className="table-scroll">
                <table className="invoice-table">
                  <thead><tr><th>Invoice</th><th>Date</th><th>Customer</th><th>Items</th><th>Payment</th><th className="right">Total</th><th>Status</th><th /></tr></thead>
                  <tbody>
                    {invoices.data.data.map((invoice) => (
                      <tr key={invoice._id}>
                        <td><Link to={`/invoices/${invoice._id}`} className="invoice-number">{invoice.invoiceNumber}</Link></td>
                        <td>{day(invoice.createdAt)}</td>
                        <td>{invoice.customerName || 'Walk-in'}<span className="table-subtitle">{invoice.customerPhone}</span></td>
                        <td>{invoice.items.reduce((sum, item) => sum + item.quantity, 0)}</td>
                        <td className="capitalize">{invoice.paymentMethod}</td>
                        <td className="right">{money(invoice.total)}</td>
                        <td><Badge kind={invoice.status === 'issued' ? 'good' : 'muted'}>{invoice.status}</Badge></td>
                        <td><Link className="text-button" to={`/invoices/${invoice._id}`}>View</Link></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pager page={invoices.data.page} limit={invoices.data.limit} total={invoices.data.total} onChange={setPage} />
            </>
          ) : <div className="invoice-empty"><strong>No invoices found</strong><p>Change the filters or complete a checkout to create the first invoice.</p><Link className="button-link" to="/pos">Open POS</Link></div>}
        </State>
      </div>
    </div>
  );
}
