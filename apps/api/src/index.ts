import { config } from './config.js';
import { runMigrations } from './db/migrate.js';
import { seedDatabaseIfEmpty } from './db/seed.js';
import { createApp } from './app.js';

async function main() {
  await runMigrations();
  await seedDatabaseIfEmpty();

  const app = createApp();
  app.listen(config.port, () => {
    console.log(`[api] InsureLedger API listening on http://localhost:${config.port}`);
    console.log(`[api] Database: ${config.usePglite ? `PGlite (${config.pgliteDataDir})` : 'PostgreSQL'}`);
    console.log(`[api] Blockchain network: ${config.blockchainNetwork}`);
  });
}

main().catch((err) => {
  console.error('[api] Fatal startup error:', err);
  process.exit(1);
});
