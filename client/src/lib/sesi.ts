// Login session kept on the device: the first login needs the district node, afterwards the app opens offline.
import { useLiveQuery } from "dexie-react-hooks";
import type { Sesi } from "../../../shared/types.ts";
import { TERTUNDA, bacaMeta, db, tulisMeta } from "./db.ts";

/** Log in against the node and store the session. Throws an Indonesian message on failure. */
export async function masuk(id: string, pin: string): Promise<Sesi> {
  let res: Response;
  try {
    res = await fetch("/api/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id, pin }),
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new Error("Belum tersambung ke server. Masuk pertama kali butuh sinyal atau Wi-Fi node kecamatan.");
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.galat ?? "Gagal masuk");
  // The previous session may have expired without a logout. Never show that user's data to the next one,
  // and never drop their unsent records (the server would refuse them under another name).
  const pemilik = await bacaMeta<string>("pemilik");
  if (pemilik && pemilik !== (body as Sesi).pengguna.id) {
    const n = await jumlahTertunda();
    if (n > 0) throw new Error(`Perangkat ini masih menyimpan ${n} catatan ${pemilik} yang belum terkirim. ${pemilik} harus masuk dulu.`);
    await bersihkan();
  }
  await tulisMeta("pemilik", (body as Sesi).pengguna.id);
  // Self-heal: a cursor without any stored events (left by an interrupted logout) would skip the whole download.
  if ((await db.peristiwa.count()) === 0) await db.meta.delete("cursor");
  await tulisMeta("sesi", body);
  return body as Sesi;
}

/** Current session, or undefined. */
export function bacaSesi(): Promise<Sesi | undefined> {
  return bacaMeta<Sesi>("sesi");
}

/** Reactive session: undefined while loading, null when logged out. */
export function useSesi(): Sesi | null | undefined {
  return useLiveQuery(async () => (await bacaSesi()) ?? null);
}

/** Number of events still waiting for upload. */
export function jumlahTertunda(): Promise<number> {
  return db.peristiwa.where("status").equals(TERTUNDA).count();
}

/** Remove the session and every downloaded record from this device. */
async function bersihkan(): Promise<void> {
  await db.transaction("rw", db.peristiwa, db.meta, async () => {
    await db.peristiwa.clear();
    await db.meta.where("kunci").anyOf(["sesi", "pemilik", "cursor", "terakhirSinkron", "unduhLagi", "server"]).delete();
  });
}

/**
 * Log out and clear this device, so the next user of a shared phone sees none of the previous user's data.
 * Refused while records are still pending, because they would be lost.
 */
export async function keluar(): Promise<void> {
  const n = await jumlahTertunda();
  if (n > 0) throw new Error(`Masih ada ${n} catatan yang belum terkirim. Sinkronkan dulu sebelum keluar.`);
  await bersihkan();
}

/** Drop an expired session but keep pending records; they upload after the same user logs in again. */
export async function sesiBerakhir(): Promise<void> {
  await db.meta.delete("sesi");
}
