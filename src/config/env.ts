import dotenv from 'dotenv';

dotenv.config();

export interface AppConfig {
  port: number;
  nodeEnv: string;
  mongoUri: string;
  jwtSecret: string;
  enableDemoLogin: boolean;
  seedSampleData: boolean;
  clientDistDir: string | undefined;
}

function requireEnv(name: string): string {
  // name is always one of the constants below, never user input, so this lookup is safe
  // eslint-disable-next-line security/detect-object-injection
  const value = process.env[name];
  if (value === undefined || value === '') {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

export const config: AppConfig = {
  port: Number(requireEnv('PORT')),
  nodeEnv: requireEnv('NODE_ENV'),
  mongoUri: requireEnv('MONGO_URI'),
  // Signs and checks the JWTs used by middleware/auth.ts. Comes from the environment so
  // it's never hardcoded or committed.
  jwtSecret: requireEnv('JWT_SECRET'),
  // Optional flags, all off unless set. See .env-example and the README.
  // ENABLE_DEMO_LOGIN=true keeps POST /auth/dev-token on in production. Only for the class
  // demo deploy, since there's no real login yet (docs/security-audit.md).
  enableDemoLogin: process.env.ENABLE_DEMO_LOGIN === 'true',
  // SEED_SAMPLE_DATA=true loads the sample resources on startup if there are none yet.
  seedSampleData: process.env.SEED_SAMPLE_DATA === 'true',
  // CLIENT_DIST_DIR=<folder> makes Express also serve the built React app (Docker/Render).
  clientDistDir: process.env.CLIENT_DIST_DIR || undefined,
};
