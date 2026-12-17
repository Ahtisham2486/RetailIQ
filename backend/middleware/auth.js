import jwt from 'jsonwebtoken';
import { User } from '../models/User.js';
import { AppError } from '../utils/AppError.js';

const cookieValue = (header, name) => header?.split(';')
  .map((part) => part.trim())
  .find((part) => part.startsWith(`${name}=`))
  ?.slice(name.length + 1);

export const requireCsrf = (req, res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.get('origin');
  const configuredOrigins = (process.env.APP_ORIGIN || '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
  const expectedOrigins = configuredOrigins.length
    ? configuredOrigins
    : process.env.NODE_ENV === 'production'
      ? [`${req.protocol}://${req.get('host')}`]
      : ['http://localhost:5173'];
  if (origin && !expectedOrigins.includes(origin)) {
    req.csrfOriginMismatch = { origin, expectedOrigins };
    throw new AppError('Cross-origin requests are not allowed', 403, 'CSRF_INVALID');
  }
  const cookie = cookieValue(req.headers.cookie, 'csrfToken');
  const header = req.headers['x-csrf-token'];
  if (!cookie || typeof header !== 'string' || cookie !== header) {
    throw new AppError('Your session security token is missing or expired. Please try again.', 403, 'CSRF_INVALID');
  }
  if (req.authCsrf && cookie !== req.authCsrf) {
    throw new AppError('Your session security token is missing or expired. Please try again.', 403, 'CSRF_INVALID');
  }
  next();
};

export const protect = async (req, res, next) => {
  const token = cookieValue(req.headers.cookie, 'accessToken');
  if (!token) throw new AppError('Please log in', 401, 'UNAUTHORIZED');

  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    throw new AppError('Invalid or expired token', 401, 'UNAUTHORIZED');
  }

  const user = await User.findById(payload.id);
  if (!user) throw new AppError('User no longer exists', 401, 'UNAUTHORIZED');

  req.user = user;
  req.authCsrf = payload.csrf;
  next();
};
