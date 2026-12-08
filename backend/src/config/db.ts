import mongoose from 'mongoose';
import { getEnv, isTest } from './env.js';

let connected = false;

export async function connectDb(uri = getEnv().MONGODB_URI): Promise<typeof mongoose> {
  if (connected && mongoose.connection.readyState === 1) return mongoose;
  mongoose.set('strictQuery', true);
  // NOTE: mongoose's global `sanitizeFilter` wraps every operator object in
  // `$eq` (e.g. `{ status: { $ne: 'x' } }` becomes `{ status: { $eq: { $ne } } }`),
  // which breaks all internal operator queries. Controllers instead coerce all
  // user input through zod/String before building filters.
  await mongoose.connect(uri, {
    autoIndex: !isTest(),
    serverSelectionTimeoutMS: 10_000,
    maxPoolSize: 20,
  });
  connected = true;
  console.log(`[bloxer] MongoDB connected (${mongoose.connection.name})`);
  return mongoose;
}

export async function disconnectDb(): Promise<void> {
  await mongoose.disconnect();
  connected = false;
}

export function dbReady(): boolean {
  return mongoose.connection.readyState === 1;
}

export function assertObjectId(id: string): boolean {
  return mongoose.Types.ObjectId.isValid(id) && String(new mongoose.Types.ObjectId(id)) === id;
}
