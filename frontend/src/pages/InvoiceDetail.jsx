import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { Badge, fmt, State } from '../components/Ui.jsx';
import { useApi } from '../hooks/useApi.js';

const money = (value) => `₹${fmt(value)}`;
const dateTime = (value) => new Date(value).toLocaleString('en-IN', {
  dateStyle: 'medium',
  timeStyle: 'short',
});

function invoiceLines(invoice) {
  return invoice.items.map((item) => [
    item.name,
    item.sku,
    `${item.quantity}`,
    money(item.unitPrice),
    money(item.itemDiscount + item.billDiscount),
    `${item.taxRate}% · ${money(item.tax)}`,
    money(item.total),
  ]);
}

async function downloadInvoicePdf(invoice) {
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ unit: 'mm', format: 'a4' });
  const left = 16;
  const right = 194;
  let y = 18;
  const writeHeading = () => {
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(18);
    pdf.text(invoice.storeName || 'RetailIQ Store', left, y);
    y += 9;
    pdf.setFontSize(12);
    pdf.text('TAX INVOICE', left, y);
    pdf.text(invoice.invoiceNumber, right, y, { align: 'right' });
    y += 7;
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(9);
    pdf.text(`Issued ${dateTime(invoice.createdAt)}`, left, y);
    pdf.text(`Status: ${invoice.status.toUpperCase()}`, right, y, { align: 'right' });
    y += 8;
    pdf.line(left, y, right, y);
    y += 7;
    pdf.text(`Customer: ${invoice.customerName || 'Walk-in customer'}`, left, y);
    pdf.text(`Phone: ${invoice.customerPhone || '—'}`, right, y, { align: 'right' });
    y += 8;
    pdf.setFont('helvetica', 'bold');
    pdf.text('Item', left, y);
    pdf.text('Qty', 105, y, { align: 'right' });
    pdf.text('Unit', 128, y, { align: 'right' });
    pdf.text('Discount', 151, y, { align: 'right' });
    pdf.text('GST', 171, y, { align: 'right' });
    pdf.text('Total', right, y, { align: 'right' });
    y += 3;
    pdf.line(left, y, right, y);
    y += 6;
  };
  writeHeading();

  for (const item of invoice.items) {
    const nameLines = pdf.splitTextToSize(`${item.name} · ${item.sku}`, 82);
    const lineHeight = Math.max(5, nameLines.length * 4.5);
    if (y + lineHeight > 268) {
      pdf.addPage();
      y = 18;
      writeHeading();
    }
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8.5);
    pdf.text(nameLines, left, y);
    pdf.text(String(item.quantity), 105, y, { align: 'right' });
    pdf.text(money(item.unitPrice), 128, y, { align: 'right' });
    pdf.text(money(item.itemDiscount + item.billDiscount), 151, y, { align: 'right' });
    pdf.text(`${item.taxRate}% / ${money(item.tax)}`, 171, y, { align: 'right' });
    pdf.text(money(item.total), right, y, { align: 'right' });
    y += lineHeight + 3;
  }

  if (y > 244) { pdf.addPage(); y = 18; }
  y += 3;
  pdf.line(115, y, right, y);
  y += 7;
  const summary = [
    ['Subtotal', money(invoice.subtotal)],
    ['Item discount', `− ${money(invoice.itemDiscount)}`],
    ['Bill discount', `− ${money(invoice.billDiscount)}`],
    ['Taxable amount', money(invoice.taxableAmount)],
    ['GST', money(invoice.taxAmount)],
    ['Total due', money(invoice.total)],
    ['Payment recorded', invoice.paymentMethod.toUpperCase()],
    ['Amount received', money(invoice.amountReceived)],
    ['Change', money(invoice.change)],
  ];
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9);
  for (const [label, value] of summary) {
    pdf.text(label, 120, y);
    pdf.text(value, right, y, { align: 'right' });
    y += 5.5;
  }
  y += 7;
  pdf.setFontSize(8);
  pdf.text('Payment method is recorded for this invoice. No payment gateway was processed.', left, y);
  pdf.save(`${invoice.invoiceNumber}.pdf`);
}

export default function InvoiceDetail() {
  const { id } = useParams();
  const invoice = useApi(`/billing/invoices/${id}`);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [reason, setReason] = useState('');

  const voidCurrentInvoice = async () => {
    if (!invoice.data || !window.confirm(`Void ${invoice.data.invoiceNumber}? Stock will be restored and linked sales excluded from analytics.`)) return;
    setBusy(true);
    setError('');
    try {
      await api(`/billing/invoices/${invoice.data._id}/void`, {
        method: 'POST',
        body: { reason },
      });
      setReason('');
      await invoice.reload();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  };

  const downloadPdf = async () => {
    setBusy(true);
    setError('');
    try {
      await downloadInvoicePdf(invoice.data);
    } catch (requestError) {
      setError(`PDF download failed: ${requestError.message}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="invoice-detail">
      <div className="invoice-detail-actions no-print">
        <Link className="text-button" to="/invoices">← Invoice history</Link>
        {invoice.data && (
          <div className="actions">
            <button type="button" className="ghost" onClick={() => window.print()} disabled={busy}>Print</button>
            <button type="button" className="ghost" onClick={downloadPdf} disabled={busy}>Download PDF</button>
            {invoice.data.status === 'issued' && <button type="button" className="danger-button" onClick={voidCurrentInvoice} disabled={busy}>{busy ? 'Working…' : 'Void invoice'}</button>}
          </div>
        )}
      </div>
      {error && <p className="error no-print" role="alert">{error}</p>}
      <State loading={invoice.loading} error={invoice.error}>
        {invoice.data && (
          <article className="invoice-sheet">
            <header className="invoice-sheet-heading">
              <div><span className="eyebrow">RETAILIQ / BILLING</span><h1>{invoice.data.storeName}</h1><p>Retail sales invoice</p></div>
              <div className="invoice-title"><strong>TAX INVOICE</strong><span>{invoice.data.invoiceNumber}</span><Badge kind={invoice.data.status === 'issued' ? 'good' : 'muted'}>{invoice.data.status}</Badge></div>
            </header>
            <div className="invoice-meta-grid">
              <div><span>Issued</span><strong>{dateTime(invoice.data.createdAt)}</strong></div>
              <div><span>Customer</span><strong>{invoice.data.customerName || 'Walk-in customer'}</strong></div>
              <div><span>Phone</span><strong>{invoice.data.customerPhone || '—'}</strong></div>
              <div><span>Payment method</span><strong className="capitalize">{invoice.data.paymentMethod}</strong></div>
              <div><span>Tax pricing</span><strong>{invoice.data.taxMode === 'inclusive' ? 'Prices include GST' : 'GST added to prices'}</strong></div>
              {invoice.data.status === 'voided' && <div><span>Voided</span><strong>{dateTime(invoice.data.voidedAt)} · {invoice.data.voidReason || 'No reason provided'}</strong></div>}
            </div>
            <div className="table-scroll">
              <table className="invoice-lines">
                <thead><tr><th>Product</th><th>SKU</th><th>Qty</th><th>Unit price</th><th>Discount</th><th>GST</th><th className="right">Line total</th></tr></thead>
                <tbody>
                  {invoiceLines(invoice.data).map((row, index) => (
                    <tr key={`${row[1]}-${index}`}>
                      <td>{row[0]}</td><td>{row[1]}</td><td>{row[2]}</td><td>{row[3]}</td><td>{row[4]}</td><td>{row[5]}</td><td className="right">{row[6]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="invoice-bottom">
              <div className="invoice-payment-note">
                <strong>Payment recording</strong>
                <p>{invoice.data.paymentMethod.toUpperCase()} is recorded as the selected payment method. This invoice does not represent a payment gateway charge.</p>
                {invoice.data.status === 'issued' && (
                  <label className="no-print">Void reason <span className="muted">(optional)</span>
                    <input maxLength="500" value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Reason for voiding this invoice" />
                  </label>
                )}
              </div>
              <dl className="invoice-totals">
                <div><dt>Subtotal</dt><dd>{money(invoice.data.subtotal)}</dd></div>
                <div><dt>Item discount</dt><dd>− {money(invoice.data.itemDiscount)}</dd></div>
                <div><dt>Bill discount</dt><dd>− {money(invoice.data.billDiscount)}</dd></div>
                <div><dt>Taxable amount</dt><dd>{money(invoice.data.taxableAmount)}</dd></div>
                <div><dt>GST total</dt><dd>{money(invoice.data.taxAmount)}</dd></div>
                <div className="invoice-total-due"><dt>Total</dt><dd>{money(invoice.data.total)}</dd></div>
                <div><dt>Amount received</dt><dd>{money(invoice.data.amountReceived)}</dd></div>
                <div><dt>Change</dt><dd>{money(invoice.data.change)}</dd></div>
              </dl>
            </div>
            <footer className="invoice-footer">Thank you for shopping with {invoice.data.storeName}.</footer>
          </article>
        )}
      </State>
    </div>
  );
}
