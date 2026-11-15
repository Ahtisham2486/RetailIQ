import { Router } from 'express';
import {
  analyzeUpload,
  getLiveStatus,
  listAnalyses,
  startLive,
  stopLive,
} from '../controllers/video.controller.js';
import { rateLimit } from '../middleware/rateLimit.js';

const router = Router();
const userKey = (req) => String(req.user._id);

router.get('/', listAnalyses);
router.post('/upload', rateLimit({ windowMs: 60 * 60 * 1000, max: 5, key: userKey }), analyzeUpload);
router.post('/live', rateLimit({ windowMs: 60 * 1000, max: 5, key: userKey }), startLive);
router.get('/live/:sessionId', getLiveStatus);
router.post('/live/:sessionId/stop', stopLive);

export default router;
