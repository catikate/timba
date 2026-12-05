// Setting up and playing matches of the dummy game (docs/games/dummy.md).
import { z } from "zod";
import { connect, HOST_KEY, newRoom } from "./socket.ts";

export type Client = Awaited<ReturnType<typeof connect>>;
export type Game = "truco" | "chess" | "sudoku" | "garabato";

export const view = z.strictObject({
  count: z.int(),
  target: z.literal(10),
  players: z.array(z.string()),
  turn: z.string().nullable(),
  winner: z.string().nullable(),
  secret: z.int().nullable(),
});

export const state = async (client: Client) => {
  const { rev, view: raw } = await client.until("state");
  return { rev, view: view.parse(raw) };
};

export async function seated(code: string, game: Game = "chess", names = ["Ro", "Fran"]) {
  await newRoom(code, game);
  const clients: Client[] = [];
  const welcomes = [];
  for (const [i, name] of names.entries()) {
    const client = await connect(code);
    welcomes.push(await client.join(name, i === 0 ? { hostKey: HOST_KEY } : {}));
    clients.push(client);
  }
  return { clients, welcomes, ids: welcomes.map((welcome) => welcome.playerId) };
}

// A started two player match, with a spectator.
export async function started(code: string, game: Game = "chess") {
  const names = game === "sudoku" ? ["Ro", "Fran"] : ["Ro", "Fran", "Luli"];
  const { clients, welcomes, ids } = await seated(code, game, names);
  const [ro, fran, luli] = clients as [Client, Client, Client];
  ro.send("start");
  const first = await state(ro);
  await state(fran);
  if (luli) await state(luli);
  return { ro, fran, luli, welcomes, ids, rev: first.rev };
}

let moves = 0;
export const act = (client: Client, add: number, rev?: number) => {
  const id = `m${++moves}`;
  client.send("action", { id, a: { add }, ...(rev === undefined ? {} : { rev }) });
  return id;
};

// Plays until Ro wins, in five moves of 2. Returns the last revision.
export async function win(ro: Client, fran: Client, rev: number) {
  for (let move = 0; move < 5; move++) {
    act(move % 2 === 0 ? ro : fran, 2, rev);
    rev = (await state(ro)).rev;
    await state(fran);
  }
  return rev;
}
