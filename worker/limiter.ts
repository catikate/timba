// Room creation limit (docs/architecture.md, "Safety and privacy"). One object per hashed client IP,
// holding only the times of recent creations.
import { DurableObject } from "cloudflare:workers";

const LIMIT = 10;
const WINDOW_MS = 10 * 60 * 1000;

export class Limiter extends DurableObject<Env> {
  // Counts this attempt and returns true, or returns false without writing if the limit is reached.
  async take(): Promise<boolean> {
    const { sql } = this.ctx.storage;
    const now = Date.now();
    sql.exec("CREATE TABLE IF NOT EXISTS hits (at INTEGER NOT NULL)");
    sql.exec("DELETE FROM hits WHERE at <= ?", now - WINDOW_MS);
    if (sql.exec<{ n: number }>("SELECT count(*) AS n FROM hits").one().n >= LIMIT) return false;
    sql.exec("INSERT INTO hits (at) VALUES (?)", now);
    await this.ctx.storage.setAlarm(now + WINDOW_MS);
    return true;
  }

  // Deletes all data once the newest attempt has left the window. Safe to run more than once.
  override async alarm(): Promise<void> {
    const { sql } = this.ctx.storage;
    sql.exec("CREATE TABLE IF NOT EXISTS hits (at INTEGER NOT NULL)");
    const { newest } = sql.exec<{ newest: number | null }>("SELECT max(at) AS newest FROM hits").one();
    if (newest !== null && newest + WINDOW_MS > Date.now()) {
      await this.ctx.storage.setAlarm(newest + WINDOW_MS);
      return;
    }
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }
}
