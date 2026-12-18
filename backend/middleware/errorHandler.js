// Express treats a function with FOUR parameters as the error handler.
export const errorHandler = (err, req, res, next) => {
  let statusCode = 500;
  let code = 'INTERNAL_ERROR';
  let message = 'Something went wrong';

  if (err.isOperational) {
    statusCode = err.statusCode;
    code = err.code;
    message = err.message;
  } else if (err.name === 'ValidationError') {
    statusCode = 400;
    code = 'VALIDATION_ERROR';
    message = Object.values(err.errors).map((e) => e.message).join(', ');
  } else if (err.name === 'CastError') {
    statusCode = 400;
    code = 'INVALID_ID';
    message = `Invalid value for ${err.path}`;
  } else if (err.code === 11000) {
    statusCode = 409;
    code = 'DUPLICATE_VALUE';
    message = 'A record with this value already exists';
  } else if (err.type === 'entity.parse.failed') {
    statusCode = 400;
    code = 'INVALID_JSON';
    message = 'Request body is not valid JSON';
  } else if (err.type === 'entity.too.large') {
    statusCode = 413;
    code = 'PAYLOAD_TOO_LARGE';
    message = 'Request is too large';
  } else if (
    err.name?.startsWith('Mongo') ||
    (err.name === 'MongooseError' && /buffering timed out/i.test(err.message))
  ) {
    statusCode = 503;
    code = 'DATABASE_UNAVAILABLE';
    message = 'The database is temporarily unavailable. Please try again.';
  }

  const logEntry = {
    requestId: req.requestId,
    timestamp: new Date().toISOString(),
    statusCode,
    code,
    method: req.method,
    path: req.path,
    errorName: err.constructor?.name || err.name || 'Error',
    ...req.csrfOriginMismatch,
  };
  const logLine = `[api:error] ${JSON.stringify(logEntry)}`;
  if (statusCode >= 500) {
    console.error(logLine);
    console.error(JSON.stringify({
      requestId: req.requestId,
      error: err.message,
      stack: process.env.NODE_ENV !== 'production' ? err.stack : undefined,
    }));
    if (process.env.ALERT_WEBHOOK_URL) {
      fetch(process.env.ALERT_WEBHOOK_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text: `RetailIQ ${statusCode} ${code} request=${req.requestId} ${req.method} ${req.path}` }),
        signal: AbortSignal.timeout(2000),
      }).catch(() => {});
    }
  } else {
    console.warn(logLine);
  }

  res.status(statusCode).json({
    success: false,
    message,
    code,
    requestId: req.requestId,
  });
};
