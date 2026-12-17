import mongoose from 'mongoose';

export function normalizeMongoUri(uri) {
  if (!uri) return uri;

  let normalized = uri;
  const queryIndex = normalized.indexOf('?');
  const base = queryIndex >= 0 ? normalized.slice(0, queryIndex) : normalized;
  const query = queryIndex >= 0 ? normalized.slice(queryIndex + 1) : '';

  if (/^mongodb(?:\+srv)?:\/\//i.test(base)) {
    const schemeEnd = base.indexOf('://') + 3;
    const authorityEndCandidates = [
      base.indexOf('/', schemeEnd),
      base.length,
    ].filter((index) => index >= 0);
    const authorityEnd = Math.min(...authorityEndCandidates);
    const hasDatabase = authorityEnd < base.length && base.slice(authorityEnd + 1).length > 0;

    if (!hasDatabase) {
      normalized = `${base.slice(0, authorityEnd)}/retailiq${queryIndex >= 0 ? `?${query}` : ''}`;
    }
  }

  if (/^mongodb\+srv:/i.test(normalized)) {
    const separator = normalized.includes('?') ? '&' : '?';
    const queryPart = normalized.includes('?')
      ? normalized.slice(normalized.indexOf('?') + 1)
      : '';
    if (!/(^|&)authSource=/.test(queryPart)) {
      normalized = `${normalized}${separator}authSource=admin`;
    }
  }

  return normalized;
}

export async function connectDB() {
  const uri = normalizeMongoUri(process.env.MONGO_URI);
  if (!uri) {
    console.error('MONGO_URI is missing in .env');
    process.exit(1);
  }
  await mongoose.connect(uri);
  console.log('MongoDB connected');
}
