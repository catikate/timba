// One Durable Object per room (docs/architecture.md, "Room lifecycle" and "Storage").
import { DurableObject } from "cloudflare:workers";
import { type Game, type RoomSummary, roomSummary } from "../shared/protocol.ts";

const CAPACITY = 12;
const EXPIRY_MS = 30 * 60 * 1000;

export class Room extends DurableObject<Env> {
  // Returns false if the code is taken. Tables are created here and nowhere else.
  async init(game: Game, hostKeyHash: string): Promise<boolean> {
    if (this.exists()) return false;
    const { sql } = this.ctx.storage;
    sql.exec("CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)");
    const meta = { game, phase: "waiting", locked: "0", hostKeyHash };
    for (const [key, value] of Object.entries(meta)) {
      sql.exec("INSERT INTO meta (key, value) VALUES (?, ?)", key, value);
    }
    // Every deadline lives in `timers`; the single alarm is set to the earliest.
    sql.exec("CREATE TABLE timers (name TEXT PRIMARY KEY, due_at INTEGER NOT NULL)");
    sql.exec("INSERT INTO timers (name, due_at) VALUES ('expiry', ?)", Date.now() + EXPIRY_MS);
    await this.scheduleAlarm();
    return true;
  }

  // `expiry` is the only timer so far. Safe to run early, twice, or after the room is gone.
  override async alarm(): Promise<void> {
    if (!this.exists()) return;
    const due = this.ctx.storage.sql.exec("SELECT 1 FROM timers WHERE name = 'expiry' AND due_at <= ?", Date.now());
    if (due.toArray().length === 0) return this.scheduleAlarm();
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }

  private async scheduleAlarm(): Promise<void> {
    const { next } = this.ctx.storage.sql.exec<{ next: number | null }>("SELECT min(due_at) AS next FROM timers").one();
    if (next !== null) await this.ctx.storage.setAlarm(next);
  }

  // Read only: looking up an unknown code must write nothing.
  summary(): RoomSummary | null {
    if (!this.exists()) return null;
    const rows = this.ctx.storage.sql.exec<{ key: string; value: string }>("SELECT key, value FROM meta").toArray();
    const meta = new Map(rows.map((row) => [row.key, row.value]));
    // Nobody can join yet; the join task replaces the player count.
    return roomSummary.parse({
      game: meta.get("game"),
      phase: meta.get("phase"),
      players: 0,
      max: CAPACITY,
      locked: meta.get("locked") === "1",
    });
  }

  private exists(): boolean {
    return (
      this.ctx.storage.sql.exec("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'meta'").toArray().length >
      0
    );
  }
}
