import { getDb, closeDb } from './db/connection.js';
import { seedIfEmpty } from './db/seed.js';
import { createApp } from './app.js';

const PORT = Number(process.env.PORT || 4000);

const db = getDb();
seedIfEmpty(db);

const app = createApp();
const server = app.listen(PORT, () => {
  console.log(`🚀 IronCore GymOS API corriendo en http://localhost:${PORT}`);
});

function shutdown() {
  server.close(() => {
    closeDb();
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
