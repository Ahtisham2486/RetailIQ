import { Link } from 'react-router-dom';
import { useState } from 'react';
import {
  Bar, BarChart, CartesianGrid, Cell, ComposedChart, Line, LineChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { useAuth } from '../AuthContext.jsx';
import { useApi } from '../hooks/useApi.js';
import { Badge, fmt, riskKind, State } from '../components/Ui.jsx';

const money = (value) => `₹${fmt(value)}`;
const categoryColors = ['var(--chart-category-1)', 'var(--chart-category-2)', 'var(--chart-category-3)', 'var(--chart-category-4)', 'var(--chart-category-5)'];

function Trend({ value }) {
  if (value === null || value === undefined) {
    return <span className="trend neutral">No previous-period data</span>;
  }
  return (
    <span className={`trend ${value > 0 ? 'positive' : value < 0 ? 'negative' : 'neutral'}`}>
      {value > 0 ? '↑' : value < 0 ? '↓' : '–'} {Math.abs(value)}% vs previous 30 days
    </span>
  );
}

function Metric({ label, value, detail }) {
  return (
    <div className="metric-card">
      <span className="metric-label">{label}</span>
      <strong className="metric-value">{value}</strong>
      {detail}
    </div>
  );
}

export default function Dashboard() {
  const { data, error, loading, reload } = useApi('/dashboard');
  const { user } = useAuth();
  const [refreshing, setRefreshing] = useState(false);
  const [dense, setDense] = useState(false);
  const [lastUpdated, setLastUpdated] = useState(new Date());

  const refreshDashboard = async () => {
    setRefreshing(true);
    await reload();
    setLastUpdated(new Date());
    setRefreshing(false);
  };

  return (
    <State loading={loading} error={error}>
      {data && (
        <div className={`dashboard ${dense ? 'dense-mode' : ''}`}>
          <div className="operations-toolbar">
            <div>
              <span className="eyebrow">OPERATIONS CONTROL / LIVE</span>
              <strong>Network snapshot</strong>
            </div>
            <div className="operations-toolbar-actions">
              <span>Updated {lastUpdated.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
              <button type="button" className={dense ? 'active' : ''} onClick={() => setDense((value) => !value)}>
                {dense ? 'Comfort view' : 'Dense view'}
              </button>
              <button type="button" onClick={refreshDashboard} disabled={refreshing}>
                {refreshing ? 'Syncing…' : 'Refresh data'}
              </button>
            </div>
          </div>
          <section className="dashboard-hero">
            <div>
              <span className="eyebrow">YOUR STORE AT A GLANCE</span>
              <h1>Welcome back{user?.name ? `, ${user.name.split(' ')[0]}` : ''}</h1>
              <p>Sales, inventory health, and the next best things to do — all in one place.</p>
            </div>
            <div className="hero-meta">
              <span className="status-chip"><i /> DATA PIPELINE READY</span>
              <strong className="mono">WINDOW / 30 DAYS</strong>
              <span>Through {String(data.asOf).slice(0, 10)}</span>
              <Link to="/pos">Open point of sale →</Link>
            </div>
          </section>

          {data.kpis.salesRecords30 === 0 && (
            <div className="empty-callout">
              <div><strong>Your store is ready for its first sales.</strong><p>Add products and import a CSV to unlock your insights.</p></div>
              <Link className="button-link" to="/products">Add products</Link>
            </div>
          )}

          <section className="metric-grid" aria-label="Business metrics">
            <Metric label="Revenue · 30 days" value={money(data.kpis.revenue30)} detail={<><span className="metric-note">Last 7 days: {money(data.kpis.revenue7)}</span><Trend value={data.kpis.revenueChange} /></>} />
            <Metric label="Units sold" value={fmt(data.kpis.units30)} detail={<Trend value={data.kpis.unitsChange} />} />
            <Metric label="Inventory value" value={money(data.kpis.inventoryValue)} detail={<span className="metric-note">At current cost</span>} />
            <Metric label="Gross profit" value={money(data.kpis.grossProfit30)} detail={<span className="metric-note">{fmt(data.kpis.profitMargin30)}% margin · last 30 days</span>} />
            <Metric label="Products tracked" value={fmt(data.kpis.productCount)} detail={<span className="metric-note">{data.kpis.salesRecords30.toLocaleString()} sales records this period</span>} />
          </section>

          <section className="billing-dashboard" aria-label="Billing analytics">
            <div className="billing-dashboard-heading">
              <div><span className="eyebrow">POINT OF SALE / ISSUED INVOICES</span><h2>Billing performance</h2><p>Voided invoices are excluded. Existing sales totals already include billed sales once.</p></div>
              <Link className="button-link" to="/invoices">Manage invoices →</Link>
            </div>
            <div className="billing-kpi-grid">
              <Metric label="Billed revenue today" value={money(data.billing.today.revenue)} detail={<span className="metric-note">Issued invoices · UTC business day</span>} />
              <Metric label="Invoices today" value={fmt(data.billing.today.invoiceCount)} detail={<span className="metric-note">Issued, not voided</span>} />
              <Metric label="Average bill value" value={money(data.billing.today.averageBillValue)} detail={<span className="metric-note">Today's billed revenue ÷ invoices</span>} />
            </div>
            <div className="billing-chart-grid">
              <article className="dashboard-panel">
                <div className="panel-heading"><div><span className="eyebrow">INVOICE TREND</span><h3>Daily billed revenue</h3></div><span className="small muted">Last 30 days</span></div>
                {data.billing.dailyTrend.some((point) => point.revenue > 0) ? (
                  <div className="chart-area billing-chart">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={data.billing.dailyTrend}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#435661" vertical={false} />
                        <XAxis dataKey="date" tickFormatter={(date) => date.slice(5)} tick={{ fill: 'var(--chart-axis)', fontSize: 10 }} tickLine={false} axisLine={false} minTickGap={20} />
                        <YAxis tick={{ fill: 'var(--chart-axis)', fontSize: 10 }} tickLine={false} axisLine={false} width={44} />
                        <Tooltip labelFormatter={(date) => String(date).slice(0, 10)} formatter={(value) => [money(value), 'Billed revenue']} />
                        <Line type="monotone" dataKey="revenue" name="Billed revenue" stroke="#73d9ce" strokeWidth={2.5} dot={false} activeDot={{ r: 4 }} />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                ) : <p className="chart-empty">Daily invoice revenue will appear here after checkout.</p>}
              </article>
              <article className="dashboard-panel">
                <div className="panel-heading"><div><span className="eyebrow">MONTHLY PERFORMANCE</span><h3>Monthly billed revenue</h3></div><span className="small muted">Last 12 months</span></div>
                {data.billing.monthlyTrend.some((point) => point.revenue > 0) ? (
                  <div className="chart-area billing-chart">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={data.billing.monthlyTrend}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#435661" vertical={false} />
                        <XAxis dataKey="month" tickFormatter={(month) => month.slice(5)} tick={{ fill: 'var(--chart-axis)', fontSize: 10 }} tickLine={false} axisLine={false} />
                        <YAxis tick={{ fill: 'var(--chart-axis)', fontSize: 10 }} tickLine={false} axisLine={false} width={44} />
                        <Tooltip labelFormatter={(month) => month} formatter={(value) => [money(value), 'Billed revenue']} />
                        <Line type="monotone" dataKey="revenue" name="Billed revenue" stroke="#a8c9ff" strokeWidth={2.5} dot={{ r: 2 }} activeDot={{ r: 4 }} />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                ) : <p className="chart-empty">Monthly invoice revenue will appear here after checkout.</p>}
              </article>
              <article className="dashboard-panel billing-insights">
                <div className="panel-heading"><div><span className="eyebrow">PAYMENT MIX</span><h3>Recorded methods today</h3></div></div>
                <div className="billing-payment-list">
                  {data.billing.paymentMethods.map((method) => (
                    <div key={method.method}><span className="capitalize">{method.method}</span><strong>{money(method.revenue)}</strong><small>{method.invoiceCount} invoices</small></div>
                  ))}
                </div>
              </article>
              <article className="dashboard-panel billing-insights">
                <div className="panel-heading"><div><span className="eyebrow">LAST 30 DAYS</span><h3>Top billed products</h3></div></div>
                {data.billing.topProducts.length ? (
                  <div className="billing-top-products">
                    {data.billing.topProducts.map((product) => (
                      <div key={product.productId}><span><strong>{product.name}</strong><small>{product.sku} · {fmt(product.units)} units</small></span><strong>{money(product.revenue)}</strong></div>
                    ))}
                  </div>
                ) : <p className="chart-empty">Billed product leaders will appear here after checkout.</p>}
              </article>
            </div>
          </section>

          <section className="action-center" aria-label="Tasks to review">
            <div className="action-center-heading"><div><span className="eyebrow">NEXT STEPS</span><h2>Things to review</h2></div><Link to="/inventory">Inventory overview →</Link></div>
            <div className="action-center-grid">
              <article>
                <h3><Link to="/inventory">Low stock</Link> <span>{data.actions.lowStockCount}</span></h3>
                {data.actions.lowStock.length ? <ul>{data.actions.lowStock.map((item) => <li key={item.sku}><strong>{item.name}</strong><small>{item.stock} on hand · minimum {item.minStock}</small></li>)}</ul> : <p className="muted small">No products are below their minimum stock.</p>}
              </article>
              <article>
                <h3><Link to="/purchasing">Overdue orders</Link> <span>{data.actions.overdueOrderCount}</span></h3>
                {data.actions.overdueOrders.length ? <ul>{data.actions.overdueOrders.map((order) => <li key={order._id}><strong>{order.orderNumber}</strong><small>Due {String(order.expectedAt).slice(0, 10)} · {order.status.replace('_', ' ')}</small></li>)}</ul> : <p className="muted small">No open purchase orders are overdue.</p>}
              </article>
              <article>
                <h3>Recent stock changes</h3>
                {data.actions.recentMovements.length ? <ul>{data.actions.recentMovements.map((movement, index) => <li key={`${movement.sku}-${movement.createdAt}-${index}`}><strong>{movement.productName}</strong><small>{movement.type} · {movement.quantityDelta > 0 ? '+' : ''}{movement.quantityDelta} · {movement.reason} · {String(movement.createdAt).slice(0, 10)}</small></li>)}</ul> : <p className="muted small">Stock movements will appear here.</p>}
              </article>
              <article>
                <h3><Link to="/sales#import-history">Import issues</Link> <span>{data.actions.importIssueCount}</span></h3>
                {data.actions.importIssues.length ? <ul>{data.actions.importIssues.map((batch) => <li key={batch.importId}><strong>{batch.fileName || 'Unnamed file'}</strong><small>{batch.rejected} rejected rows · <Link to="/sales#import-history">Review</Link></small></li>)}</ul> : <p className="muted small">No rejected rows in recent imports.</p>}
              </article>
            </div>
          </section>

          <section className="dashboard-charts">
            <article className="dashboard-panel sales-panel">
              <div className="panel-heading">
                <div><span className="eyebrow">PERFORMANCE</span><h2>Sales over time</h2></div>
                <span className="chart-key"><i /> Revenue <i className="units-key" /> Units</span>
              </div>
              {data.trend.some((point) => point.revenue > 0 || point.units > 0) ? (
                <div className="chart-area">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={data.trend} margin={{ top: 12, right: 8, left: 4, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#edf1f2" vertical={false} />
                      <XAxis dataKey="date" tickFormatter={(date) => date.slice(5)} tick={{ fill: 'var(--chart-axis)', fontSize: 11 }} tickLine={false} axisLine={false} minTickGap={24} />
                      <YAxis yAxisId="revenue" tickFormatter={(value) => value >= 1000 ? `${(value / 1000).toFixed(0)}k` : value} tick={{ fill: 'var(--chart-axis)', fontSize: 11 }} tickLine={false} axisLine={false} width={40} />
                      <YAxis yAxisId="units" orientation="right" tick={{ fill: 'var(--chart-axis)', fontSize: 11 }} tickLine={false} axisLine={false} width={32} />
                      <Tooltip
                        labelFormatter={(date) => String(date).slice(0, 10)}
                        formatter={(value, name) => [name === 'Revenue' ? money(value) : `${fmt(value)} units`, name]}
                        contentStyle={{ border: '1px solid #e3e9eb', borderRadius: 10, boxShadow: '0 8px 28px #10232f12' }}
                      />
                      <Bar yAxisId="revenue" dataKey="revenue" name="Revenue" fill="#dcefee" radius={[3, 3, 0, 0]} maxBarSize={16} />
                      <Line yAxisId="units" dataKey="units" name="Units" type="monotone" stroke="#e59c3b" strokeWidth={2.5} dot={false} activeDot={{ r: 4 }} />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              ) : <p className="chart-empty">Sales trends will appear here after you import sales.</p>}
            </article>

            <article className="dashboard-panel category-panel">
              <div className="panel-heading">
                <div><span className="eyebrow">WHAT SELLS</span><h2>Revenue by category</h2></div>
                <Link to="/products">Products →</Link>
              </div>
              {data.categories.length > 0 ? (
                <div className="chart-area category-chart">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.categories} layout="vertical" margin={{ top: 4, right: 16, left: 4, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#edf1f2" horizontal={false} />
                      <XAxis type="number" tickFormatter={(value) => value >= 1000 ? `${(value / 1000).toFixed(0)}k` : value} tick={{ fill: 'var(--chart-axis)', fontSize: 11 }} tickLine={false} axisLine={false} />
                      <YAxis type="category" dataKey="category" tick={{ fill: 'var(--chart-axis)', fontSize: 11 }} tickLine={false} axisLine={false} width={90} />
                      <Tooltip formatter={(value) => [money(value), 'Revenue']} contentStyle={{ border: '1px solid #e3e9eb', borderRadius: 10 }} />
                      <Bar dataKey="revenue" radius={[0, 5, 5, 0]} maxBarSize={24}>
                        {data.categories.map((category, index) => <Cell key={category.category} fill={categoryColors[index % categoryColors.length]} />)}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : <p className="chart-empty">Category performance will appear when sales are imported.</p>}
            </article>
          </section>

          <section className="dashboard-lower">
            <article className="dashboard-panel">
              <div className="panel-heading">
                <div><span className="eyebrow">REVENUE LEADERS</span><h2>Top products</h2></div>
                <Link to="/products">All products →</Link>
              </div>
              {data.topProducts.length > 0 ? (
                <div className="table-scroll">
                  <table>
                    <thead><tr><th>Product</th><th>Units</th><th className="right">Revenue</th></tr></thead>
                    <tbody>{data.topProducts.map((product, index) => (
                      <tr key={product.sku ?? product.name}>
                        <td><span className="rank">{String(index + 1).padStart(2, '0')}</span><span>{product.name}<span className="table-subtitle">{product.sku}</span></span></td>
                        <td>{fmt(product.units)}</td><td className="right">{money(product.revenue)}</td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              ) : <p className="chart-empty">Your best-selling products will appear here.</p>}
            </article>

            <article className="dashboard-panel">
              <div className="panel-heading">
                <div><span className="eyebrow">ACTION REQUIRED</span><h2>Inventory health</h2></div>
                <Link to="/inventory">Full report →</Link>
              </div>
              <div className="risk-summary">
                <div><Badge kind="bad">{data.riskCounts.High} high</Badge><Badge kind="warn">{data.riskCounts.Medium} medium</Badge></div>
                <span>{data.kpis.slowMovingCount} slow or dead</span>
              </div>
              {data.atRisk.length > 0 ? (
                <div className="table-scroll">
                  <table>
                    <thead><tr><th>Product</th><th>Stock left</th><th>Risk</th></tr></thead>
                    <tbody>{data.atRisk.map((product) => (
                      <tr key={product.name}>
                        <td>{product.name}</td><td>{product.daysLeft === null ? '—' : `${fmt(product.daysLeft)} days`}</td>
                        <td><Badge kind={riskKind[product.risk]}>{product.risk}</Badge></td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              ) : <p className="chart-empty">No products are currently at high or medium stock-out risk.</p>}
            </article>
          </section>

          <nav className="dashboard-actions" aria-label="Quick actions">
            <Link to="/products"><span>＋</span><div><strong>Manage products</strong><small>Update stock and pricing</small></div><b>→</b></Link>
            <Link to="/sales"><span>⇧</span><div><strong>Import sales</strong><small>Upload and check a CSV</small></div><b>→</b></Link>
            <Link to="/forecast"><span>⌁</span><div><strong>Explore forecasts</strong><small>Plan demand ahead</small></div><b>→</b></Link>
          </nav>
        </div>
      )}
    </State>
  );
}
