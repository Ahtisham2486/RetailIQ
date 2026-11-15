import { Router } from 'express';
import {
  cancelPurchaseOrder,
  createPurchaseOrder,
  createSupplier,
  deleteSupplier,
  listPurchaseOrders,
  listSuppliers,
  placePurchaseOrder,
  receivePurchaseOrder,
  updateSupplier,
} from '../controllers/supplier.controller.js';

const router = Router();
router.get('/suppliers', listSuppliers);
router.post('/suppliers', createSupplier);
router.put('/suppliers/:id', updateSupplier);
router.delete('/suppliers/:id', deleteSupplier);
router.get('/purchase-orders', listPurchaseOrders);
router.post('/purchase-orders', createPurchaseOrder);
router.post('/purchase-orders/:id/order', placePurchaseOrder);
router.post('/purchase-orders/:id/receive', receivePurchaseOrder);
router.post('/purchase-orders/:id/cancel', cancelPurchaseOrder);
export default router;
