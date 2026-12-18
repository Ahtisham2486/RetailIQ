import { Router } from 'express';
import { protect, requireCsrf } from '../middleware/auth.js';
import { rateLimit } from '../middleware/rateLimit.js';
import healthRoutes from './health.routes.js';
import authRoutes from './auth.routes.js';
import productRoutes from './product.routes.js';
import saleRoutes from './sale.routes.js';
import inventoryRoutes from './inventory.routes.js';
import forecastRoutes from './forecast.routes.js';
import videoRoutes from './video.routes.js';
import supplierRoutes from './supplier.routes.js';
import billingRoutes from './billing.routes.js';
import { getDashboard } from '../controllers/dashboard.controller.js';
import { chat } from '../controllers/assistant.controller.js';

const router = Router();

// Public
router.use('/health', healthRoutes);
router.use('/auth', authRoutes);

// Everything below needs a valid token. req.user is set by protect.
router.use(protect);
router.use(requireCsrf);
router.use('/products', productRoutes);
router.use('/sales', saleRoutes);
router.use('/inventory', inventoryRoutes);
router.use('/forecasts', forecastRoutes);
router.use('/video', videoRoutes);
router.use('/billing', billingRoutes);
router.use('/', supplierRoutes);
router.get('/dashboard', getDashboard);
router.post('/assistant/chat', rateLimit({ windowMs: 60000, max: 20, key: (req) => String(req.user._id) }), chat);

export default router;
