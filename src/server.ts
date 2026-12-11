import app, { initDatabase } from './app';
import { config } from './config/env';
import { seedSampleResourcesIfEmpty } from './services/resource.service';

async function startServer(): Promise<void> {
  const connected = await initDatabase();

  if (connected && config.seedSampleData) {
    const added = await seedSampleResourcesIfEmpty();
    console.log(`Sample data: added ${added} resources (0 means some already existed)`);
  }

  app.listen(config.port, () => {
    console.log(`CampusHub backend listening on port ${config.port} (${config.nodeEnv})`);
  });
}

startServer().catch((error: unknown) => {
  console.error('Failed to start server:', error);
  process.exit(1);
});
