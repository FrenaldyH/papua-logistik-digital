// PIN login and session tokens, using only node:crypto.
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import type { Db } from "./db.ts";
import { cariPengguna } from "./db.ts";
import type { PenggunaNode, Sesi } from "../shared/types.ts";

const SESI_HARI = 30; // a field device may stay offline for long stretches; its token must outlive that
const BATAS_GAGAL = 5;
const KUNCI_MS = 5 * 60_000;

/** Hash a PIN as "salt:hash" (hex). scrypt is deliberately slow so a leaked database resists guessing. */
export function hashPin(pin: string): string {
  const salt = randomBytes(16);
  return `${salt.toString("hex")}:${scryptSync(pin, salt, 32).toString("hex")}`;
}

/** Compare a PIN with a stored hash in constant time. */
export function cocokPin(pin: string, simpanan: string): boolean {
  const [salt, hash] = simpanan.split(":");
  if (!salt || !hash) return false;
  const hitung = scryptSync(pin, Buffer.from(salt, "hex"), 32);
  return timingSafeEqual(hitung, Buffer.from(hash, "hex"));
}

// ponytail: in-memory lockout per user id, resets on restart; move to the DB if servers restart often.
const gagal = new Map<string, { n: number; sampai: number }>();

/** Check a PIN and open a session; null when wrong, unknown, inactive or temporarily locked. */
export function login(db: Db, id: string, pin: string, sekarang = Date.now()): Sesi | null {
  const g = gagal.get(id);
  if (g && g.n >= BATAS_GAGAL && sekarang < g.sampai) return null;
  const p = cariPengguna(db, id);
  if (!p || !p.aktif || !cocokPin(pin, p.pinHash)) {
    const n = g && sekarang < g.sampai ? g.n + 1 : 1;
    gagal.set(id, { n, sampai: sekarang + KUNCI_MS });
    return null;
  }
  gagal.delete(id);
  const token = randomBytes(32).toString("base64url");
  const kedaluwarsa = new Date(sekarang + SESI_HARI * 86_400_000).toISOString();
  db.prepare("INSERT INTO sesi (token, pengguna_id, kedaluwarsa) VALUES (?, ?, ?)").run(token, p.id, kedaluwarsa);
  return { token, pengguna: { id: p.id, nama: p.nama, peran: p.peran, kecamatan: p.kecamatan } };
}

/** Is this user id locked out right now (for a clearer error message)? */
export function terkunci(id: string, sekarang = Date.now()): boolean {
  const g = gagal.get(id);
  return !!g && g.n >= BATAS_GAGAL && sekarang < g.sampai;
}

/** Resolve a bearer token to an active user, or null. */
export function penggunaDariToken(db: Db, token: string | undefined, sekarang = new Date()): PenggunaNode | null {
  if (!token) return null;
  const s = db.prepare("SELECT pengguna_id, kedaluwarsa FROM sesi WHERE token = ?").get(token) as
    { pengguna_id: string; kedaluwarsa: string } | undefined;
  if (!s || s.kedaluwarsa < sekarang.toISOString()) return null;
  const p = cariPengguna(db, s.pengguna_id);
  return p && p.aktif ? p : null;
}

/** Constant-time comparison of the shared node key. */
export function cocokKunci(diberikan: string | undefined, benar: string): boolean {
  if (!diberikan) return false;
  const a = Buffer.from(diberikan), b = Buffer.from(benar);
  return a.length === b.length && timingSafeEqual(a, b);
}
