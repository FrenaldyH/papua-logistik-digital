// Device <-> district node sync (ADR-6 tier 1). Runs when the signal returns, every 30 s while online,
// after each new record, and on demand. Never loses data: pending events stay until the node accepts them.
import { useSyncExternalStore } from "react";
import type { BalasanSinkron } from "../../../shared/types.ts";
import { DITOLAK, TERKIRIM, TERTUNDA, bacaMeta, db, idPerangkat, tulisMeta } from "./db.ts";
import { bacaSesi, sesiBerakhir } from "./sesi.ts";

const HALAMAN = 500;
const INTERVAL_MS = 30_000;

export interface StatusSinkron {
  online: boolean;
  sedang: boolean; // a sync is running
  galat: string | null; // last failure, shown to the user
}

// Tiny external store so React components re-render when the status changes.
let status: StatusSinkron = { online: navigator.onLine, sedang: false, galat: null };
const pendengar = new Set<() => void>();
const ubah = (s: Partial<StatusSinkron>) => {
  status = { ...status, ...s };
  pendengar.forEach((f) => f());
};

/** React hook for the live sync status. */
export function useStatusSinkron(): StatusSinkron {
  return useSyncExternalStore((f) => (pendengar.add(f), () => pendengar.delete(f)), () => status);
}

/** Upload pending events and download new ones, page by page, until both directions are drained. */
export async function sinkron(): Promise<void> {
  if (status.sedang || !navigator.onLine) return;
  const sesi = await bacaSesi();
  if (!sesi) return;
  ubah({ sedang: true });
  try {
    for (;;) {
      // Oldest first: a correction must not arrive before the record it voids.
      const keluar = (await db.peristiwa.where("status").equals(TERTUNDA).toArray())
        .sort((a, b) => a.e.dibuatPada.localeCompare(b.e.dibuatPada)).slice(0, HALAMAN);
      const cursor = (await bacaMeta<number>("cursor")) ?? 0;
      const server = await bacaMeta<string>("server");
      const perangkat = await idPerangkat();
      const res = await fetch("/api/sync", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${sesi.token}` },
        body: JSON.stringify({ cursor, server, peristiwa: keluar.map((b) => b.e) }),
        signal: AbortSignal.timeout(30_000),
      });
      if (res.status === 401) {
        await sesiBerakhir();
        throw new Error("Sesi berakhir, silakan masuk lagi. Catatan yang belum terkirim tetap aman.");
      }
      if (!res.ok) throw new Error(`Server menolak sinkron (HTTP ${res.status})`);
      const b = (await res.json()) as BalasanSinkron;

      // The server was replaced (R8): it may lack what this phone sent to the old one, so queue our records again.
      const serverBaru = server !== undefined && server !== b.server;

      const sesiMasihSama = await db.transaction("rw", db.peristiwa, db.meta, async () => {
        // The user may have logged out while this request was in flight: never write their data back.
        if ((await bacaSesi())?.token !== sesi.token) return false;
        // Server copies carry diterimaPada; they replace local ones with the same id.
        await db.peristiwa.bulkPut(b.peristiwa.map((e) => ({ id: e.id, jenis: e.jenis, status: TERKIRIM, e })));
        await db.peristiwa.where("id").anyOf(b.diterima).modify({ status: TERKIRIM });
        if (serverBaru) {
          await db.peristiwa.where("status").equals(TERKIRIM)
            .filter((x) => x.e.perangkatId === perangkat && x.e.petugasId === sesi.pengguna.id && !b.diterima.includes(x.id))
            .modify({ status: TERTUNDA });
        }
        for (const d of b.ditolak) await db.peristiwa.update(d.id, { status: DITOLAK, alasan: d.alasan });
        await tulisMeta("cursor", b.cursor);
        await tulisMeta("server", b.server);
        // Tells the dashboard the last page has arrived. Written only on change: every write re-reads all rows.
        if ((await bacaMeta<boolean>("unduhLagi")) !== b.lagi) await tulisMeta("unduhLagi", b.lagi);
        await tulisMeta("terakhirSinkron", new Date().toISOString());
        return true;
      });
      if (!sesiMasihSama || (!serverBaru && !b.lagi && keluar.length < HALAMAN)) break;
    }
    ubah({ galat: null });
  } catch (err) {
    const pesan = err instanceof TypeError || (err as Error).name === "TimeoutError"
      ? "Server tidak terjangkau. Data tetap tersimpan di perangkat ini." : (err as Error).message;
    ubah({ galat: pesan });
  } finally {
    ubah({ sedang: false });
  }
}

/** Start automatic syncing; call once at app start. */
export function mulaiSinkronOtomatis(): void {
  window.addEventListener("online", () => { ubah({ online: true }); sinkron(); });
  window.addEventListener("offline", () => ubah({ online: false }));
  setInterval(() => { if (navigator.onLine) sinkron(); }, INTERVAL_MS);
  sinkron();
}
