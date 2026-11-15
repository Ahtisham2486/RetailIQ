import { Router } from 'express';
import { generate, list, getOne, evaluation } from '../controllers/forecast.controller.js';

const router = Router();
router.get('/', list);
router.get('/evaluation', evaluation);
router.post('/generate', generate);
router.get('/:productId', getOne);
export default router;
