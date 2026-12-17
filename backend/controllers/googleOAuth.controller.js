import { randomBytes, timingSafeEqual } from 'node:crypto';
import { User } from '../models/User.js';
import { AppError } from '../utils/AppError.js';
import { createAuthSession } from './auth.controller.js';

const STATE_COOKIE = 'googleOAuthState';
const STATE_PATH = '/api/auth/google';
const stateCookieOptions = (res) => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production' && Boolean(res.req.secure),
  sameSite: 'lax',
  path: STATE_PATH,
});

const googleConfig = () => ({
  clientId: process.env.GOOGLE_CLIENT_ID,
  clientSecret: process.env.GOOGLE_CLIENT_SECRET,
  redirectUri: process.env.GOOGLE_REDIRECT_URI,
});

export const googleProviderStatus = (_req, res) => {
  const { clientId, clientSecret, redirectUri } = googleConfig();
  res.json({
    success: true,
    data: { google: Boolean(clientId && clientSecret && redirectUri) },
  });
};

export const startGoogleOAuth = (_req, res) => {
  const { clientId, clientSecret, redirectUri } = googleConfig();
  if (!clientId || !clientSecret || !redirectUri) {
    throw new AppError('Google sign-in is not configured.', 503, 'OAUTH_NOT_CONFIGURED');
  }

  const state = randomBytes(32).toString('hex');
  res.cookie(STATE_COOKIE, state, { ...stateCookieOptions(res), maxAge: 10 * 60 * 1000 });
  const authorization = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  authorization.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    state,
    prompt: 'select_account',
  }).toString();
  res.redirect(302, authorization.toString());
};

const clearStateCookie = (res) => res.clearCookie(STATE_COOKIE, stateCookieOptions(res));
const loginRedirect = (res, result) => res.redirect(303, `/login?oauth=${result}`);

const stateMatches = (expected, actual) => {
  if (typeof expected !== 'string' || typeof actual !== 'string') return false;
  const expectedBytes = Buffer.from(expected);
  const actualBytes = Buffer.from(actual);
  return expectedBytes.length === actualBytes.length && timingSafeEqual(expectedBytes, actualBytes);
};

async function loadGoogleProfile(code) {
  const { clientId, clientSecret, redirectUri } = googleConfig();
  const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    }),
    signal: AbortSignal.timeout(10000),
  });
  const token = await tokenResponse.json().catch(() => null);
  if (!tokenResponse.ok || typeof token?.access_token !== 'string') {
    throw new Error('Google token exchange failed.');
  }

  const profileResponse = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
    headers: { Authorization: `Bearer ${token.access_token}` },
    signal: AbortSignal.timeout(10000),
  });
  const profile = await profileResponse.json().catch(() => null);
  if (!profileResponse.ok || typeof profile?.sub !== 'string' ||
      typeof profile.email !== 'string' || profile.email_verified !== true) {
    throw new Error('Google did not return a verified email address.');
  }
  return {
    googleId: profile.sub,
    email: profile.email.toLowerCase().trim(),
    name: typeof profile.name === 'string' && profile.name.trim()
      ? profile.name.trim().slice(0, 120)
      : profile.email.split('@')[0],
  };
}

async function findOrCreateGoogleUser(profile) {
  const linkedUser = await User.findOne({ googleId: profile.googleId });
  if (linkedUser) return linkedUser;

  const existingUser = await User.findOne({ email: profile.email });
  if (existingUser) {
    if (existingUser.googleId && existingUser.googleId !== profile.googleId) {
      throw new Error('This email is linked to a different Google account.');
    }
    existingUser.googleId = profile.googleId;
    await existingUser.save();
    return existingUser;
  }

  return User.create({
    name: profile.name,
    email: profile.email,
    googleId: profile.googleId,
  });
}

export const finishGoogleOAuth = async (req, res) => {
  const cookieState = req.headers.cookie?.split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${STATE_COOKIE}=`))
    ?.slice(STATE_COOKIE.length + 1);
  const queryState = req.query.state;
  clearStateCookie(res);

  if (!stateMatches(cookieState, queryState)) {
    return loginRedirect(res, 'invalid_state');
  }
  if (req.query.error) {
    return loginRedirect(res, req.query.error === 'access_denied' ? 'cancelled' : 'failed');
  }
  if (typeof req.query.code !== 'string' || !req.query.code) {
    return loginRedirect(res, 'failed');
  }

  try {
    const profile = await loadGoogleProfile(req.query.code);
    const user = await findOrCreateGoogleUser(profile);
    createAuthSession(user, res);
    return res.redirect(303, '/');
  } catch (error) {
    console.error('Google OAuth sign-in failed:', error instanceof Error ? error.name : 'UnknownError');
    return loginRedirect(res, 'failed');
  }
};
