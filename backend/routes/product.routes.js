import { Router } from 'express';
import {
  getProducts, getProductsById, createProduct, updateProduct, deleteProduct,
  exportProductsCsv, importProductsCsv,
} from '../controllers/product.controller.js';

const router = Router();
router.get('/', getProducts);
router.get('/export.csv', exportProductsCsv);
router.post('/import', importProductsCsv);
router.post('/', createProduct);
router.get('/:id', getProductsById);
router.put('/:id', updateProduct);
router.delete('/:id', deleteProduct);
export default router;
