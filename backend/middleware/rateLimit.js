// Tiny in-memory rate limiter (fine for one server; use Redis if you run many).
export function rateLimit({ windowMs, max, key = (req) => req.ip }) {
  const hits = new Map(); // key -> [timestamps]
  return (req, res, next) => {
    const now = Date.now();
    const k = key(req);
    const recent = (hits.get(k) ?? []).filter((t) => now - t < windowMs);
    if (recent.length >= max) {
      return res.status(429).json({ success: false, message: 'Too many requests, slow down', code: 'RATE_LIMITED' });
    }
    recent.push(now);
    hits.set(k, recent);
    next();
  };
}
