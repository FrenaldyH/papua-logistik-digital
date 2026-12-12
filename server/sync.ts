// Two-tier periodic sync (ADR-6): device -> district node -> central. Events are immutable and keyed by
// a global id, so merging is "insert if not present": uploading twice or out of order is harmless.
import type { Db } from "./db.ts";
import { bacaMeta, nonaktifkanSelain, simpanPengguna, transaksiDb, tulisMeta } from "./db.ts";
import type { BalasanNode, Kecamatan, PenggunaNode, Peristiwa, PeristiwaDari, PermintaanNode } from "../shared/types.ts";
import { alasanTolakBatal } from "../shared/rumus.ts";

export const HALAMAN = 500; // events per sync page, small enough for a weak connection

/** Store events idempotently. Stamps diterimaPada on first receipt (sync latency, N2). Returns stored ids. */
export function simpan(db: Db, list: Peristiwa[], asal: "lokal" | "hulu", sekarang = new Date().toISOString()): string[] {
  const st = db.prepare("INSERT OR IGNORE INTO peristiwa (id, jenis, kecamatan, asal, json) VALUES (?, ?, ?, ?, ?)");
  return transaksiDb(db, () => list.map((e) => {
    const x = e.diterimaPada ? e : { ...e, diterimaPada: sekarang };
    st.run(x.id, x.jenis, x.kecamatan, asal, JSON.stringify(x));
    return x.id;
  }));
}

/** Check a void request against the stored record it refers to. Returns a reason, or null when allowed. */
export function periksaKoreksi(db: Db, e: PeristiwaDari<"koreksi">, p: PenggunaNode): string | null {
  // Uploaded again after a lost reply: it was allowed then, so later events must not turn it into a refusal.
  if (db.prepare("SELECT 1 FROM peristiwa WHERE id = ?").get(e.id)) return null;
  const ref = db.prepare("SELECT json FROM peristiwa WHERE id = ?").get(e.data.refId) as { json: string } | undefined;
  if (!ref) return "Catatan yang dibatalkan tidak ditemukan";
  const asal = JSON.parse(ref.json) as Peristiwa;
  if (asal.kecamatan !== e.kecamatan) return "Kecamatan tidak sama dengan catatan asal";
  // ponytail: scans all settlements and receipts; corrections are rare. Add an indexed ref column if that changes.
  const aktif = db.prepare(`SELECT json FROM peristiwa WHERE jenis IN ('pelunasan', 'penerimaan')
    AND ? IN (json ->> '$.data.refId', json ->> '$.data.pengirimanId')
    AND id NOT IN (SELECT json ->> '$.data.refId' FROM peristiwa WHERE jenis = 'koreksi')`).all(asal.id) as { json: string }[];
  return alasanTolakBatal(asal, p, e.dibuatPada, aktif.map((r) => JSON.parse(r.json) as Peristiwa));
}

/**
 * One page of events after `cursor`. `kecamatan` limits it to that district plus organisation-wide
 * events (catalogue, tariffs); undefined returns everything (central dashboard).
 */
export function ambilSejak(db: Db, cursor: number, kecamatan?: Kecamatan | null, batas = HALAMAN):
  { peristiwa: Peristiwa[]; cursor: number; lagi: boolean } {
  const rows = (kecamatan
    ? db.prepare("SELECT seq, json FROM peristiwa WHERE seq > ? AND (kecamatan = ? OR kecamatan IS NULL) ORDER BY seq LIMIT ?")
      .all(cursor, kecamatan, batas + 1)
    : db.prepare("SELECT seq, json FROM peristiwa WHERE seq > ? ORDER BY seq LIMIT ?").all(cursor, batas + 1)
  ) as { seq: number; json: string }[];
  const halaman = rows.slice(0, batas);
  return {
    peristiwa: halaman.map((r) => JSON.parse(r.json) as Peristiwa),
    cursor: halaman.length ? halaman[halaman.length - 1].seq : cursor,
    lagi: rows.length > batas,
  };
}

/** Every stored event, for KPI computation on the server. */
export function semuaPeristiwa(db: Db, kecamatan?: Kecamatan | null): Peristiwa[] {
  const rows = (kecamatan
    ? db.prepare("SELECT json FROM peristiwa WHERE kecamatan = ? OR kecamatan IS NULL ORDER BY seq").all(kecamatan)
    : db.prepare("SELECT json FROM peristiwa ORDER BY seq").all()) as { json: string }[];
  return rows.map((r) => JSON.parse(r.json) as Peristiwa);
}

/** Local events this node has not yet pushed to central. */
export function tertunda(db: Db): number {
  const sampai = Number(bacaMeta(db, "kirimSampai") ?? 0);
  return (db.prepare("SELECT COUNT(*) AS n FROM peristiwa WHERE asal = 'lokal' AND seq > ?").get(sampai) as { n: number }).n;
}

export interface OpsiHulu {
  hulu: string; // central base URL
  kecamatan: Kecamatan;
  kunci: string; // shared node key
}

/**
 * Node side of tier 2: push unsent local events, pull central events for this district and the user list.
 * Loops page by page until both directions are drained. Throws when central is unreachable;
 * nothing is lost, the next run resumes from the stored cursors.
 */
export async function sinkronHulu(db: Db, o: OpsiHulu): Promise<{ dikirim: number; diterima: number }> {
  let dikirim = 0, diterima = 0;
  for (;;) {
    const kirimSampai = Number(bacaMeta(db, "kirimSampai") ?? 0);
    const lokal = db.prepare("SELECT seq, json FROM peristiwa WHERE asal = 'lokal' AND seq > ? ORDER BY seq LIMIT ?")
      .all(kirimSampai, HALAMAN) as { seq: number; json: string }[];
    const body: PermintaanNode = {
      kecamatan: o.kecamatan,
      cursor: Number(bacaMeta(db, "cursorHulu") ?? 0),
      server: bacaMeta(db, "idHulu"),
      peristiwa: lokal.map((r) => JSON.parse(r.json) as Peristiwa),
    };
    const res = await fetch(`${o.hulu}/api/node/sync`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-kunci-node": o.kunci },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) throw new Error(`pusat menolak sinkron: HTTP ${res.status}`);
    const b = (await res.json()) as BalasanNode;

    // Central was replaced: it may lack what we sent to the old one, so push every local event again.
    const huluBaru = body.server !== undefined && body.server !== b.server;
    transaksiDb(db, () => {
      for (const p of b.pengguna) simpanPengguna(db, p);
      // An empty list means a central without accounts (not seeded yet): never lock a whole district out for that.
      if (b.pengguna.length) nonaktifkanSelain(db, b.pengguna.map((p) => p.id));
      if (huluBaru) tulisMeta(db, "kirimSampai", "0");
      else if (lokal.length) tulisMeta(db, "kirimSampai", String(lokal[lokal.length - 1].seq));
      tulisMeta(db, "idHulu", b.server);
      tulisMeta(db, "cursorHulu", String(b.cursor));
      tulisMeta(db, "terakhirSinkronHulu", new Date().toISOString());
    });
    simpan(db, b.peristiwa, "hulu");
    dikirim += lokal.length;
    diterima += b.peristiwa.length;
    if (b.ditolak.length) console.warn(`[sync] pusat menolak ${b.ditolak.length} event:`, b.ditolak.slice(0, 3));
    if (!huluBaru && !b.lagi && lokal.length < HALAMAN) return { dikirim, diterima };
  }
}
