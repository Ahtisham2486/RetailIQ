import bcrypt from 'bcryptjs';
import { randomBytes } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { User } from '../models/User.js';
import { AppError } from '../utils/AppError.js';

const isText = (v) => typeof v === 'string' && v.trim() !== '';
const publicUser = (u) => ({ id: u._id, name: u.name, email: u.email, role: u.role });
const cookieValue = (header, name) => header?.split(';')
  .map((part) => part.trim())
  .find((part) => part.startsWith(`${name}=`))
  ?.slice(name.length + 1);
const cookieOptions = (res) => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production' && Boolean(res.req.secure),
  sameSite: 'lax',
  path: '/api',
});

export const createAuthSession = (user, res) => {
  const csrfToken = randomBytes(32).toString('hex');
  const token = jwt.sign({ id: user._id, csrf: csrfToken }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || '1h',
  });
  const options = cookieOptions(res);
  res.cookie('accessToken', token, options);
  res.cookie('csrfToken', csrfToken, options);
  return csrfToken;
};

export const register = async (req, res) => {
  const { name, email, password } = req.body ?? {};
  if (!isText(name) || !isText(email) || !isText(password)) {
    throw new AppError('Name, email and password are required', 400, 'VALIDATION_ERROR');
  }
  if (password.length < 8) {
    throw new AppError('Password must be at least 8 characters', 400, 'VALIDATION_ERROR');
  }
  const hash = await bcrypt.hash(password, 12);
  const user = await User.create({ name, email, password: hash });
  res.status(201).json({ success: true, data: publicUser(user) });
};

export const login = async (req, res) => {
  const { email, password } = req.body ?? {};
  if (!isText(email) || !isText(password)) {
    throw new AppError('Email and password are required', 400, 'VALIDATION_ERROR');
  }
  const user = await User.findOne({ email: email.toLowerCase().trim() }).select('+password');
  const ok = Boolean(user?.password && await bcrypt.compare(password, user.password));
  if (!ok) throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');

  const csrfToken = createAuthSession(user, res);
  res.json({ success: true, data: { csrfToken, user: publicUser(user) } });
};

export const me = async (req, res) => {
  res.cookie('csrfToken', req.authCsrf, cookieOptions(res));
  res.json({ success: true, data: { ...publicUser(req.user), csrfToken: req.authCsrf } });
};

export const csrf = (req, res) => {
  let csrfToken = randomBytes(32).toString('hex');
  const accessToken = cookieValue(req.headers.cookie, 'accessToken');
  if (accessToken) {
    try {
      const payload = jwt.verify(accessToken, process.env.JWT_SECRET);
      if (typeof payload.csrf === 'string') csrfToken = payload.csrf;
    } catch {
      // Public unauthenticated challenges remain valid for login/register.
    }
  }
  res.cookie('csrfToken', csrfToken, { ...cookieOptions(res), maxAge: 24 * 60 * 60 * 1000 });
  res.json({ success: true, data: { csrfToken } });
};

export const logout = (req, res) => {
  const options = cookieOptions(res);
  res.clearCookie('accessToken', options);
  res.clearCookie('csrfToken', options);
  res.json({ success: true, data: { message: 'Logged out' } });
};
