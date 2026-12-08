import mongoose from 'mongoose';

export async function connectDB() {
  const uri = process.env.MONGODB_URI;
  const dbName = process.env.MONGODB_DB_NAME || 'queryleaf';

  if (!uri) {
    throw new Error('MONGODB_URI is missing in server/.env');
  }

  mongoose.set('strictQuery', true);

  const conn = await mongoose.connect(uri, {
    dbName,
    serverSelectionTimeoutMS: 10000,
  });

  console.log(
    `[MongoDB] Connected to host="${conn.connection.host}" db="${conn.connection.name}"`
  );
  return conn;
}

export function getDbStatus() {
  const states = {
    0: 'disconnected',
    1: 'connected',
    2: 'connecting',
    3: 'disconnecting',
  };
  return states[mongoose.connection.readyState] || 'unknown';
}
