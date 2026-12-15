import { getConfig } from './config.js';
import { initDb, closeDb } from './db.js';
import { seedDatabase } from './seed.js';
import { createApp } from './app.js';

const config = getConfig();

initDb();
seedDatabase();

const app = createApp();
const server = app.listen(config.port, () => {
  console.log(`[AMP Server] Listening on http://localhost:${config.port} (${config.nodeEnv})`);
});

function shutdown(signal) {
  console.log(`[AMP Server] Received ${signal}, shutting down...`);
  server.close(() => {
    closeDb();
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
