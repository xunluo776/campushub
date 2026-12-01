// Starts the Express API for the Playwright E2E tests (used by webServer in
// playwright.config.ts). It runs against a throwaway in-memory MongoDB with the sample
// resources loaded, so the tests don't need a local Mongo or Docker, and every test run
// starts from the same clean data.
import { MongoMemoryServer } from 'mongodb-memory-server';

// same resources as src/scripts/seed.ts
const sampleResources = [
  { name: 'Study Room 302', type: 'ROOM', location: 'Snell Library, Floor 3', isAvailable: true },
  { name: 'Study Room 415', type: 'ROOM', location: 'Snell Library, Floor 4', isAvailable: false },
  {
    name: '3D Printer A',
    type: 'EQUIPMENT',
    location: 'Richards Hall, Makerspace',
    isAvailable: true,
  },
  { name: 'Robotics Lab 1', type: 'LAB', location: 'ISEC, Room 142', isAvailable: true },
];

async function main(): Promise<void> {
  const mongoServer = await MongoMemoryServer.create();

  // src/config/env.ts reads these when it's first imported, so set them before
  // importing anything from src/
  process.env.MONGO_URI = mongoServer.getUri();
  process.env.NODE_ENV = 'test';
  // throwaway secret for the E2E run only (the reservation routes need JWTs since Lab 10)
  if (process.env.JWT_SECRET === undefined) {
    process.env.JWT_SECRET = 'e2e-only-jwt-secret-not-used-anywhere-real';
  }
  if (process.env.PORT === undefined) {
    process.env.PORT = '3100';
  }

  const { default: app, initDatabase } = await import('../src/app');
  const { ResourceModel } = await import('../src/models/Resource.model');

  const connected = await initDatabase();
  if (!connected) {
    throw new Error('could not connect to the in-memory MongoDB');
  }
  await ResourceModel.insertMany(sampleResources);

  const port = Number(process.env.PORT);
  app.listen(port, () => {
    console.log(`E2E API listening on port ${port} with seeded in-memory MongoDB`);
  });

  // stop the in-memory MongoDB when Playwright shuts the server down
  async function shutdown(): Promise<void> {
    await mongoServer.stop();
    process.exit(0);
  }
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main().catch((error: unknown) => {
  console.error('Failed to start the E2E API:', error);
  process.exit(1);
});
