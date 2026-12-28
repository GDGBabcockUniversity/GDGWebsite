import "server-only";
import pg from "pg";

let pool;

function database() {
  const connectionString = process.env.EVENTS_DATABASE_URL;
  if (!connectionString) {
    throw Object.assign(new Error("Event storage is unavailable"), { statusCode: 503 });
  }
  pool ??= new pg.Pool({ connectionString, max: 4 });
  return pool;
}

export function query(sql, values) {
  return database().query(sql, values);
}

export async function transaction(callback) {
  const client = await database().connect();
  try {
    await client.query("BEGIN");
    const result = await callback(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
