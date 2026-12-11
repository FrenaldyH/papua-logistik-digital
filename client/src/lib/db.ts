// Device storage (IndexedDB via Dexie). Holds every event the device knows, each with its upload status,
// plus small settings (session, sync cursor, device id). This is what lets a kader work offline for days (N1).
import Dexie, { type Table } from "dexie";
import type { Jenis, Peristiwa } from "../../../shared/types.ts";

/** Upload status of an event on this device. */
export const TERTUNDA = 0; // recorded here, not yet accepted by the node
export const TERKIRIM = 1; // stored on a server (or came from one)
export const DITOLAK = 2; // refused by the server; kept for display, excluded from state

export interface BarisLokal {
  id: string;
  jenis: Jenis;
  status: typeof TERTUNDA | typeof TERKIRIM | typeof DITOLAK;
  alasan?: string; // rejection reason
  e: Peristiwa;
}

export interface BarisMeta {
  kunci: string;
  nilai: unknown;
}

/** Typed Dexie database. `declare` keeps Dexie's own table getters intact under ES class fields. */
class DbLokal extends Dexie {
  declare peristiwa: Table<BarisLokal, string>;
  declare meta: Table<BarisMeta, string>;

  constructor() {
    super("papua-logistik");
    this.version(1).stores({ peristiwa: "id, status, jenis", meta: "kunci" });
  }
}

export const db = new DbLokal();

/** Read a setting. */
export async function bacaMeta<T>(kunci: string): Promise<T | undefined> {
  return (await db.meta.get(kunci))?.nilai as T | undefined;
}

/** Write a setting. */
export async function tulisMeta(kunci: string, nilai: unknown): Promise<void> {
  await db.meta.put({ kunci, nilai });
}

/** Stable random id of this device, created on first use. */
export async function idPerangkat(): Promise<string> {
  let id = await bacaMeta<string>("perangkatId");
  if (!id) {
    id = crypto.randomUUID();
    await tulisMeta("perangkatId", id);
  }
  return id;
}

/** Ask the browser not to evict our data when storage runs low (offline records must survive). */
export async function mintaPenyimpananTetap(): Promise<boolean> {
  return (await navigator.storage?.persist?.()) ?? false;
}
