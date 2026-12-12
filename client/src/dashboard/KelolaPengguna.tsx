// User administration for the admin (central server only). Changes reach a node with its next sync.
import { useEffect, useState, type FormEvent } from "react";
import { UserPlus } from "lucide-react";
import type { Kecamatan, PenggunaAdmin, Peran, PermintaanPengguna } from "../../../shared/types.ts";
import { KECAMATAN, PERAN, PERAN_LAPANGAN } from "../../../shared/types.ts";
import { api } from "../lib/api.ts";
import { Daftar, Isian, RingkasanGalat, Tag, Tombol } from "../ui.tsx";
import { Kartu, Kepala, Tabel } from "./bagian.tsx";

const LABEL: Record<Peran, string> = { kader: "Kader", agen: "Agen", toko: "Toko kampung", keuangan: "Keuangan", logistik: "Logistik", manajemen: "Manajemen", admin: "Admin" };
const KOSONG: PermintaanPengguna = { id: "", nama: "", peran: "kader", kecamatan: "A", aktif: true, baru: true, pin: "" };

/** User list with a create/edit form. The server validates; its message is shown as the form error. */
export default function KelolaPengguna() {
  const [daftar, setDaftar] = useState<PenggunaAdmin[]>();
  const [f, setF] = useState<PermintaanPengguna>();
  const [galat, setGalat] = useState<{ pesan: string }[]>([]);
  const [pesan, setPesan] = useState("");

  useEffect(() => { api<PenggunaAdmin[]>("/api/pengguna").then(setDaftar, (e: Error) => setGalat([{ pesan: e.message }])); }, []);

  /** Open the form for a new or existing user. */
  const buka = (u: PermintaanPengguna) => { setGalat([]); setPesan(""); setF(u); };

  /** Send the form; the reply is the refreshed list. */
  async function simpan(ev: FormEvent) {
    ev.preventDefault();
    try {
      setDaftar(await api<PenggunaAdmin[]>("/api/pengguna", { ...f!, id: f!.id.trim().toLowerCase(), pin: f!.pin || undefined }));
      setPesan(`${f!.nama} tersimpan.`);
      setGalat([]);
      setF(undefined);
    } catch (err) {
      setGalat([{ pesan: (err as Error).message }]);
    }
  }

  return (
    <>
      <Kepala judul="Pengguna" ket="Akun dibuat di pusat lalu disalin ke node, jadi petugas tetap bisa masuk saat node tidak terhubung ke pusat.">
        {!f && <Tombol onClick={() => buka(KOSONG)}><UserPlus aria-hidden /> Tambah pengguna</Tombol>}
      </Kepala>
      <RingkasanGalat galat={galat} />
      {f && (
        <Kartu judul={f.baru ? "Pengguna baru" : `Ubah ${f.id}`} className="mb-6 max-w-2xl">
          <form onSubmit={simpan} noValidate>
            <Isian id="u-id" label="Nama pengguna" petunjuk="Huruf kecil, dipakai untuk masuk. Contoh: kader.a2" value={f.id} disabled={!f.baru}
              autoCapitalize="none" autoComplete="off" onChange={(e) => setF({ ...f, id: e.target.value })} className="disabled:opacity-60" />
            <Isian id="u-nama" label="Nama lengkap" value={f.nama} autoComplete="off" maxLength={100} onChange={(e) => setF({ ...f, nama: e.target.value })} />
            <div className="grid gap-x-4 sm:grid-cols-2">
              <Daftar id="u-peran" label="Peran" value={f.peran} opsi={PERAN.map((p) => ({ nilai: p, label: LABEL[p] }))}
                onChange={(e) => setF({ ...f, peran: e.target.value as Peran, kecamatan: f.kecamatan ?? "A" })} />
              {PERAN_LAPANGAN.includes(f.peran) && <Daftar id="u-kec" label="Kecamatan" value={f.kecamatan ?? "A"}
                opsi={KECAMATAN.map((x) => ({ nilai: x, label: `Kecamatan ${x}` }))} onChange={(e) => setF({ ...f, kecamatan: e.target.value as Kecamatan })} />}
            </div>
            <Isian id="u-pin" type="password" label={f.baru ? "PIN" : "PIN baru"} petunjuk={f.baru ? "6 angka" : "Kosongkan bila tidak diganti. Mengganti PIN mengakhiri sesi lama."}
              inputMode="numeric" maxLength={6} autoComplete="new-password" value={f.pin ?? ""} onChange={(e) => setF({ ...f, pin: e.target.value })} />
            <label className="mb-5 flex min-h-12 items-center gap-3 text-lg">
              <input type="checkbox" checked={f.aktif} onChange={(e) => setF({ ...f, aktif: e.target.checked })} className="size-6 accent-utama" /> Akun aktif
            </label>
            <div className="flex gap-3"><Tombol type="submit">Simpan pengguna</Tombol><Tombol type="button" varian="kedua" onClick={() => { setF(undefined); setGalat([]); }}>Batal</Tombol></div>
          </form>
        </Kartu>
      )}
      <p role="status" className="mb-2 min-h-7 font-semibold text-sukses">{pesan}</p>
      {daftar && (
        <Tabel nama="Daftar pengguna" kosong="Belum ada pengguna."
          kolom={[{ judul: "Nama pengguna" }, { judul: "Nama" }, { judul: "Peran" }, { judul: "Kec." }, { judul: "Status" }, { judul: "Tindakan" }]}>
          {daftar.map((u) => (
            <tr key={u.id}>
              <td className="font-mono">{u.id}</td><td>{u.nama}</td><td>{LABEL[u.peran]}</td><td>{u.kecamatan ?? "Semua"}</td>
              <td>{u.aktif ? <Tag nada="sukses">Aktif</Tag> : <Tag nada="netral">Nonaktif</Tag>}</td>
              <td><Tombol varian="kedua" onClick={() => buka({ ...u, baru: false, pin: "" })}>Ubah<span className="sr-only"> {u.id}</span></Tombol></td>
            </tr>
          ))}
        </Tabel>
      )}
    </>
  );
}
