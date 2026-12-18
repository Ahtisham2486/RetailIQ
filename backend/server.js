import app from './app.js';
import { connectDB } from './config/db.js';

const missingConfiguration = ['JWT_SECRET', 'MONGO_URI']
  .filter((name) => !process.env[name]?.trim());

if (missingConfiguration.length) {
  console.error(`Missing required environment variable(s): ${missingConfiguration.join(', ')}`);
  process.exitCode = 1;
} else {
  const port = Number(process.env.PORT || 5000);

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    console.error('PORT must be an integer between 1 and 65535');
    process.exitCode = 1;
  } else {
    app.listen(port, '0.0.0.0', () => {
      console.log(`Server listening on port ${port}`);
    });

    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

    async function connectWithRetry() {
      let delayMs = 1000;
      while (true) {
        try {
          await connectDB();
          return;
        } catch (error) {
          const errorMessage = error instanceof Error
            ? error.message.replace(/mongodb(?:\+srv)?:\/\/\S+/gi, 'mongodb://[redacted]')
            : 'Unknown connection error';
          console.error(`[startup] MongoDB connection failed; retrying in ${delayMs}ms: ${errorMessage}`);
          await wait(delayMs);
          delayMs = Math.min(delayMs * 2, 30000);
        }
      }
    }

    void connectWithRetry();
  }
}
