import { Router } from 'express';
import { getRisks, getSlowMoving } from '../controllers/inventory.controller.js';
import { adjustStock, listStockMovements } from '../controllers/supplier.controller.js';

const router = Router();
router.get('/risks', getRisks);
router.get('/slow-moving', getSlowMoving);
router.get('/movements', listStockMovements);
router.post('/adjustments', adjustStock);
export default router;
