import app from './app.js';
import { connectDB } from './config/db.js';

if (!process.env.JWT_SECRET) {
  console.error('JWT_SECRET is missing in .env');
  process.exit(1);
}

const port = process.env.PORT || 5000;

async function start() {
  try {
    await connectDB(); // connect first, then open the door
    app.listen(port, () => console.log(`Server running on http://localhost:${port}`));
  } catch (error) {
    console.error('Failed to start:', error.message);
    process.exit(1);
  }
}

start();
