// User administration (central server, admin only). Nodes receive the result on their next sync.
import type { Db } from "./db.ts";
import { cariPengguna, simpanPengguna } from "./db.ts";
import { hashPin } from "./auth.ts";
import type { Kecamatan, PermintaanPengguna } from "../shared/types.ts";
import { KECAMATAN, PERAN, PERAN_LAPANGAN } from "../shared/types.ts";

/** Validate and store a user sent by `adminId`. Returns a reason when refused, or null when saved. */
export function aturPengguna(db: Db, body: unknown, adminId: string): string | null {
  const b = (body ?? {}) as Partial<PermintaanPengguna>;
  if (typeof b.id !== "string" || !/^[a-z0-9][a-z0-9._-]{1,30}$/.test(b.id)) return "Nama pengguna: 2–31 huruf kecil, angka, titik, atau strip";
  if (typeof b.nama !== "string" || !b.nama.trim() || b.nama.length > 100) return "Isi nama lengkap";
  if (!PERAN.includes(b.peran!)) return "Peran tidak dikenal";
  if (typeof b.aktif !== "boolean") return "Status aktif tidak valid";
  const lapangan = PERAN_LAPANGAN.includes(b.peran!);
  if (lapangan && !KECAMATAN.includes(b.kecamatan as Kecamatan)) return "Petugas lapangan harus punya kecamatan";
  if (b.pin !== undefined && (typeof b.pin !== "string" || !/^\d{6}$/.test(b.pin))) return "PIN harus 6 angka";

  const lama = cariPengguna(db, b.id);
  if (b.baru && lama) return `Nama pengguna ${b.id} sudah dipakai`;
  if (!b.baru && !lama) return `Pengguna ${b.id} tidak ditemukan`;
  if (!lama && !b.pin) return "PIN wajib diisi untuk pengguna baru";
  // Admins cannot lock themselves out; another admin has to do it.
  if (b.id === adminId && (!b.aktif || b.peran !== "admin")) return "Anda tidak bisa menonaktifkan atau mengubah peran akun sendiri";

  simpanPengguna(db, {
    id: b.id, nama: b.nama.trim(), peran: b.peran!, kecamatan: lapangan ? b.kecamatan! : null,
    aktif: b.aktif, pinHash: b.pin ? hashPin(b.pin) : lama!.pinHash,
  });
  return null;
}
