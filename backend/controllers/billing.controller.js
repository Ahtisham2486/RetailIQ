import { Invoice } from '../models/Invoice.js';
import { createInvoice, voidInvoice } from '../services/billing.service.js';
import { asString, escapeRegex, getPaging } from '../utils/helpers.js';
import { AppError } from '../utils/AppError.js';

function parseDate(value, label, inclusiveEnd = false) {
  const text = asString(value);
  if (!text) return null;
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(text);
  const date = new Date(dateOnly ? `${text}T00:00:00.000Z` : text);
  if (Number.isNaN(date.getTime())) {
    throw new AppError(`${label} date is invalid.`, 400, 'VALIDATION_ERROR');
  }
  if (dateOnly && date.toISOString().slice(0, 10) !== text) {
    throw new AppError(`${label} date is invalid.`, 400, 'VALIDATION_ERROR');
  }
  if (dateOnly && inclusiveEnd) date.setUTCHours(23, 59, 59, 999);
  return date;
}

export const checkout = async (req, res) => {
  const idempotencyKey = req.get?.('Idempotency-Key') ?? req.headers?.['idempotency-key'];
  const result = await createInvoice({
    owner: req.user._id,
    user: req.user,
    body: req.body,
    idempotencyKey,
  });
  res.status(result.duplicate ? 200 : 201).json({
    success: true,
    data: result.invoice,
    duplicate: result.duplicate,
  });
};

export const listInvoices = async (req, res) => {
  const { page, limit, skip } = getPaging(req.query, 20);
  const filter = { owner: req.user._id };
  const status = asString(req.query.status);
  if (status) {
    if (!['issued', 'voided'].includes(status)) {
      throw new AppError('Invoice status filter is invalid.', 400, 'VALIDATION_ERROR');
    }
    filter.status = status;
  }
  const query = asString(req.query.q);
  if (query) {
    const expression = new RegExp(escapeRegex(query), 'i');
    filter.$or = [
      { invoiceNumber: expression },
      { customerName: expression },
      { customerPhone: expression },
    ];
  }
  const from = parseDate(req.query.from, 'From');
  const to = parseDate(req.query.to, 'To', true);
  if (from || to) {
    filter.createdAt = {
      ...(from ? { $gte: from } : {}),
      ...(to ? { $lte: to } : {}),
    };
  }

  const [data, total] = await Promise.all([
    Invoice.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    Invoice.countDocuments(filter),
  ]);
  res.json({ success: true, data, page, limit, total });
};

export const getInvoice = async (req, res) => {
  const invoice = await Invoice.findOne({ _id: req.params.id, owner: req.user._id }).lean();
  if (!invoice) throw new AppError('Invoice not found.', 404, 'INVOICE_NOT_FOUND');
  res.json({ success: true, data: invoice });
};

export const voidInvoiceById = async (req, res) => {
  const result = await voidInvoice({
    owner: req.user._id,
    invoiceId: req.params.id,
    userId: req.user._id,
    reason: req.body?.reason,
  });
  res.json({
    success: true,
    data: result.invoice,
    duplicate: result.duplicate,
  });
};
