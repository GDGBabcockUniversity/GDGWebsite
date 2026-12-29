import "server-only";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";

let db;

export function eventDatabase() {
  const connectionString = process.env.EVENTS_DATABASE_URL;
  if (!connectionString) {
    throw Object.assign(new Error("Event storage is unavailable"), { statusCode: 503 });
  }
  db ??= drizzle(new pg.Pool({ connectionString, max: 4 }));
  return db;
}
