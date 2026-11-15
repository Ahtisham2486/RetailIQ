import { Router } from 'express';
import { previewImport, importSales, listImports, undoImport, listSales } from '../controllers/sale.controller.js';

const router = Router();
router.get('/', listSales);
router.get('/imports', listImports);
router.post('/import/preview', previewImport);
router.post('/import', importSales);
router.post('/imports/:importId/undo', undoImport);
export default router;
