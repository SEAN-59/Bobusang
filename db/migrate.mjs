import { readFile } from "node:fs/promises";
import pg from "pg";

if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required");
const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
try {
  await db.query(await readFile(new URL("./001-app-versions.sql", import.meta.url), "utf8"));
  await db.query(await readFile(new URL("./002-notices.sql", import.meta.url), "utf8"));
} finally {
  await db.end();
}
