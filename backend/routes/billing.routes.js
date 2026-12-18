import { Router } from 'express';
import { checkout, getInvoice, listInvoices, voidInvoiceById } from '../controllers/billing.controller.js';
import { rateLimit } from '../middleware/rateLimit.js';

const router = Router();

const ownerKey = (req) => String(req.user._id);
router.post('/checkout', rateLimit({ windowMs: 60_000, max: 30, key: ownerKey }), checkout);
router.get('/invoices', listInvoices);
router.get('/invoices/:id', getInvoice);
router.post('/invoices/:id/void', rateLimit({ windowMs: 60_000, max: 20, key: ownerKey }), voidInvoiceById);

export default router;
