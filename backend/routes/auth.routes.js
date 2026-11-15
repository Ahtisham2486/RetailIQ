import { Router } from 'express';
import { csrf, login, logout, me, register } from '../controllers/auth.controller.js';
import { protect, requireCsrf } from '../middleware/auth.js';
import { rateLimit } from '../middleware/rateLimit.js';
import { finishGoogleOAuth, googleProviderStatus, startGoogleOAuth } from '../controllers/googleOAuth.controller.js';

const router = Router();
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 30 }); // slows password guessing
router.get('/csrf', csrf);
router.get('/providers', googleProviderStatus);
router.get('/google', authLimiter, startGoogleOAuth);
router.get('/google/callback', finishGoogleOAuth);
router.post('/register', requireCsrf, authLimiter, register);
router.post('/login', requireCsrf, authLimiter, login);
router.get('/me', protect, me);
router.post('/logout', protect, requireCsrf, logout);
export default router;
