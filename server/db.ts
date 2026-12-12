// SQLite storage (built-in node:sqlite). One file per server: the central server or one district node.
import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import type { Kecamatan, PenggunaNode, Peran } from "../shared/types.ts";

export type Db = DatabaseSync;

/** Open (and create if needed) the database with its schema. */
export function bukaDb(path: string): Db {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA journal_mode = WAL;
    -- Event log. seq is this server's own order and is the sync cursor; id is globally unique (UUID),
    -- so an event uploaded twice is stored once. asal: 'lokal' = received here, 'hulu' = pulled from central.
    CREATE TABLE IF NOT EXISTS peristiwa (
      seq INTEGER PRIMARY KEY AUTOINCREMENT,
      id TEXT NOT NULL UNIQUE,
      jenis TEXT NOT NULL,
      kecamatan TEXT,
      asal TEXT NOT NULL,
      json TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS peristiwa_kecamatan ON peristiwa (kecamatan, seq);
    CREATE TABLE IF NOT EXISTS pengguna (
      id TEXT PRIMARY KEY,
      nama TEXT NOT NULL,
      peran TEXT NOT NULL,
      kecamatan TEXT,
      pin_hash TEXT NOT NULL,
      aktif INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS sesi (
      token TEXT PRIMARY KEY,
      pengguna_id TEXT NOT NULL,
      kedaluwarsa TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS meta (kunci TEXT PRIMARY KEY, nilai TEXT NOT NULL);
  `);
  // Identifies this database. Cursors are only meaningful within it: a replaced or restored server starts over.
  db.prepare("INSERT OR IGNORE INTO meta (kunci, nilai) VALUES ('idServer', ?)").run(randomUUID());
  return db;
}

/** Read a key/value setting (sync cursors, last contact times). */
export function bacaMeta(db: Db, kunci: string): string | undefined {
  const row = db.prepare("SELECT nilai FROM meta WHERE kunci = ?").get(kunci) as { nilai: string } | undefined;
  return row?.nilai;
}

/** Write a key/value setting. */
export function tulisMeta(db: Db, kunci: string, nilai: string): void {
  db.prepare("INSERT INTO meta (kunci, nilai) VALUES (?, ?) ON CONFLICT (kunci) DO UPDATE SET nilai = excluded.nilai")
    .run(kunci, nilai);
}

/** Run a function inside one transaction (all or nothing). */
export function transaksiDb<T>(db: Db, fn: () => T): T {
  db.exec("BEGIN");
  try {
    const hasil = fn();
    db.exec("COMMIT");
    return hasil;
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

interface BarisPengguna { id: string; nama: string; peran: string; kecamatan: string | null; pin_hash: string; aktif: number }

/** Map a database row to the replicated user shape. */
function kePengguna(r: BarisPengguna): PenggunaNode {
  return { id: r.id, nama: r.nama, peran: r.peran as Peran, kecamatan: r.kecamatan as Kecamatan | null, pinHash: r.pin_hash, aktif: r.aktif === 1 };
}

/** Find one user by id. */
export function cariPengguna(db: Db, id: string): PenggunaNode | undefined {
  const r = db.prepare("SELECT * FROM pengguna WHERE id = ?").get(id) as BarisPengguna | undefined;
  return r && kePengguna(r);
}

/** Users a district node needs: its own district plus organisation-wide staff. */
export function daftarPengguna(db: Db, kecamatan?: Kecamatan): PenggunaNode[] {
  const rows = kecamatan
    ? db.prepare("SELECT * FROM pengguna WHERE kecamatan = ? OR kecamatan IS NULL ORDER BY id").all(kecamatan)
    : db.prepare("SELECT * FROM pengguna ORDER BY id").all();
  return (rows as unknown as BarisPengguna[]).map(kePengguna);
}

/** Deactivate users missing from central's list for this node (e.g. moved to another district). */
export function nonaktifkanSelain(db: Db, ids: string[]): void {
  db.prepare("UPDATE pengguna SET aktif = 0 WHERE id NOT IN (SELECT value FROM json_each(?))").run(JSON.stringify(ids));
}

/** Insert or update a user. A changed PIN ends that user's sessions here, on central and on every node alike. */
export function simpanPengguna(db: Db, p: PenggunaNode): void {
  db.prepare("DELETE FROM sesi WHERE pengguna_id = ? AND EXISTS (SELECT 1 FROM pengguna WHERE id = ? AND pin_hash <> ?)")
    .run(p.id, p.id, p.pinHash);
  db.prepare(`INSERT INTO pengguna (id, nama, peran, kecamatan, pin_hash, aktif) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT (id) DO UPDATE SET nama = excluded.nama, peran = excluded.peran, kecamatan = excluded.kecamatan,
    pin_hash = excluded.pin_hash, aktif = excluded.aktif`)
    .run(p.id, p.nama, p.peran, p.kecamatan, p.pinHash, p.aktif ? 1 : 0);
}
