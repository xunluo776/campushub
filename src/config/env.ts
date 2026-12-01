import dotenv from 'dotenv';

dotenv.config();

export interface AppConfig {
  port: number;
  nodeEnv: string;
  mongoUri: string;
  jwtSecret: string;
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
};
