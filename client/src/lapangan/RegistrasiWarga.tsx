// F1 resident registration, one question per page (GOV.UK pattern), then a check-answers page and a QR card.
// Works fully offline: the member number is derived from a device-generated UUID, so no server is needed.
import { useMemo, useState, type FormEvent } from "react";
import { Printer, ShoppingBasket, UserPlus } from "lucide-react";
import type { Sesi, Warga } from "../../../shared/types.ts";
import { catat } from "../lib/catat.ts";
import { useKeadaan } from "../lib/keadaan.ts";
import { KodeQR } from "../lib/qr.tsx";
import { pindah, useMulaiDariAtas } from "../lib/rute.ts";
import { BilahAtas, DaftarPeriksa, Isian, PanelSelesai, Pilihan, RingkasanGalat, Tombol } from "../ui.tsx";

type Langkah = "nama" | "kampung" | "hp" | "periksa" | "selesai";
const URUTAN: Langkah[] = ["nama", "kampung", "hp", "periksa"];
const LAIN = "__lain";

/** Registration wizard for kader and agents. */
export default function RegistrasiWarga({ sesi }: { sesi: Sesi }) {
  const k = useKeadaan();
  const kec = sesi.pengguna.kecamatan!;
  const [langkah, setLangkah] = useState<Langkah>("nama");
  const [dariPeriksa, setDariPeriksa] = useState(false); // after "Ubah", "Lanjut" returns to the check page
  const [nama, setNama] = useState("");
  const [kampung, setKampung] = useState<string>();
  const [kampungLain, setKampungLain] = useState("");
  const [punyaHp, setPunyaHp] = useState<"ya" | "tidak">();
  const [hp, setHp] = useState("");
  const [galat, setGalat] = useState<{ id?: string; pesan: string }[]>([]);
  const [tersimpan, setTersimpan] = useState<Warga>();
  useMulaiDariAtas(langkah);

  // Villages already known in this district, so most registrations are a single tap.
  const daftarKampung = useMemo(() => [...new Set([...k.warga.values()].filter((w) => w.kecamatan === kec).map((w) => w.kampung))].sort(), [k.warga, kec]);
  const kampungFinal = kampung === LAIN ? kampungLain.trim() : kampung;

  /** Validate the current page; returns errors. */
  function periksa(l: Langkah): { id?: string; pesan: string }[] {
    if (l === "nama" && nama.trim().length < 2) return [{ id: "nama", pesan: "Isi nama lengkap warga" }];
    if (l === "kampung" && !kampung) return [{ id: "kampung", pesan: "Pilih kampung tempat tinggal" }];
    if (l === "kampung" && kampung === LAIN && kampungLain.trim().length < 2) return [{ id: "kampung-lain", pesan: "Tulis nama kampung" }];
    if (l === "hp" && !punyaHp) return [{ id: "punya-hp", pesan: "Pilih apakah warga punya HP" }];
    if (l === "hp" && punyaHp === "ya" && !/^08\d{8,11}$/.test(hp.replace(/[\s-]/g, ""))) return [{ id: "hp", pesan: "Nomor HP diawali 08, 10 sampai 13 angka" }];
    return [];
  }

  /** Go to the next page if the current one is valid. */
  function lanjut(ev: FormEvent) {
    ev.preventDefault();
    const g = periksa(langkah);
    setGalat(g);
    if (g.length) return;
    setLangkah(dariPeriksa ? "periksa" : URUTAN[URUTAN.indexOf(langkah) + 1]);
    setDariPeriksa(false);
  }

  /** Back one page, or home from the first page. */
  function kembali() {
    setGalat([]);
    const i = URUTAN.indexOf(langkah);
    if (langkah === "selesai" || i <= 0) pindah("/");
    else setLangkah(dariPeriksa ? "periksa" : URUTAN[i - 1]);
    setDariPeriksa(false);
  }

  /** Jump to a page from the check page. */
  const ubah = (l: Langkah) => () => { setDariPeriksa(true); setLangkah(l); };

  /** Record the resident on this device (synced later). */
  async function simpan() {
    const id = crypto.randomUUID();
    const w: Warga = {
      id, nomor: `${kec}-${id.replace(/-/g, "").slice(0, 6).toUpperCase()}`, nama: nama.trim(), kampung: kampungFinal!, kecamatan: kec,
      ...(punyaHp === "ya" ? { hp: hp.replace(/[\s-]/g, "") } : {}), diubahPada: new Date().toISOString(),
    };
    await catat("warga", w);
    setTersimpan(w);
    setLangkah("selesai");
  }

  /** Reset for the next resident. */
  function ulang() {
    setNama(""); setKampung(undefined); setKampungLain(""); setPunyaHp(undefined); setHp(""); setTersimpan(undefined); setLangkah("nama");
  }

  const nomorLangkah = URUTAN.indexOf(langkah) + 1;
  return (
    <>
      <BilahAtas judul="Daftar Warga" kembali={kembali} />
      <main className="mx-auto max-w-md p-4">
        {langkah !== "selesai" && <p className="mb-1 text-redup">Langkah {nomorLangkah} dari {URUTAN.length}</p>}
        <RingkasanGalat galat={galat} />

        {langkah === "nama" && (
          <form onSubmit={lanjut} noValidate>
            <h2 className="mb-4 text-2xl font-bold">Siapa nama warga?</h2>
            <Isian id="nama" label="Nama lengkap" petunjuk="Sesuai yang biasa dipakai di kampung" autoComplete="off"
              value={nama} onChange={(e) => setNama(e.target.value)} galat={galat.find((g) => g.id === "nama")?.pesan} />
            <Tombol type="submit" className="w-full">Lanjut</Tombol>
          </form>
        )}

        {langkah === "kampung" && (
          <form onSubmit={lanjut} noValidate>
            <Pilihan id="kampung" legend={`Di kampung mana ${nama.trim()} tinggal?`} nilai={kampung} onChange={setKampung}
              opsi={[...daftarKampung.map((kp) => ({ nilai: kp, label: `Kampung ${kp}` })), { nilai: LAIN, label: "Kampung lain" }]}
              galat={galat.find((g) => g.id === "kampung")?.pesan} />
            {kampung === LAIN && (
              <Isian id="kampung-lain" label="Nama kampung" value={kampungLain} onChange={(e) => setKampungLain(e.target.value)}
                galat={galat.find((g) => g.id === "kampung-lain")?.pesan} />
            )}
            <Tombol type="submit" className="w-full">Lanjut</Tombol>
          </form>
        )}

        {langkah === "hp" && (
          <form onSubmit={lanjut} noValidate>
            <Pilihan id="punya-hp" legend="Apakah warga punya HP sendiri?" petunjuk="Warga tanpa HP tetap bisa bertransaksi dibantu kader."
              nilai={punyaHp} onChange={setPunyaHp} opsi={[{ nilai: "ya", label: "Ya, punya HP" }, { nilai: "tidak", label: "Tidak punya HP" }]}
              galat={galat.find((g) => g.id === "punya-hp")?.pesan} />
            {punyaHp === "ya" && (
              <Isian id="hp" label="Nomor HP" type="tel" inputMode="tel" autoComplete="off" value={hp}
                onChange={(e) => setHp(e.target.value)} galat={galat.find((g) => g.id === "hp")?.pesan} />
            )}
            <Tombol type="submit" className="w-full">Lanjut</Tombol>
          </form>
        )}

        {langkah === "periksa" && (
          <>
            <h2 className="mb-4 text-2xl font-bold">Periksa data warga</h2>
            <DaftarPeriksa baris={[
              { label: "Nama", nilai: nama.trim(), ubah: ubah("nama") },
              { label: "Kampung", nilai: `Kampung ${kampungFinal}`, ubah: ubah("kampung") },
              { label: "Nomor HP", nilai: punyaHp === "ya" ? hp : "Tidak punya HP", ubah: ubah("hp") },
              { label: "Kecamatan", nilai: `Kecamatan ${kec}` },
            ]} />
            <p className="mb-4 text-redup">Data dipakai hanya untuk pencatatan distribusi, tidak untuk menetapkan harga per warga.</p>
            <Tombol onClick={simpan} className="w-full"><UserPlus aria-hidden /> Simpan warga</Tombol>
          </>
        )}

        {langkah === "selesai" && tersimpan && (
          <>
            <div className="print:hidden"><PanelSelesai judul="Warga terdaftar">Nomor anggota <strong>{tersimpan.nomor}</strong></PanelSelesai></div>
            <section aria-label="Kartu anggota" className="mb-6 flex flex-col items-center rounded-xl border-2 border-garis bg-kartu p-4">
              <p className="font-semibold text-redup">Kartu Anggota PapuaLogistik</p>
              <p className="text-xl font-bold">{tersimpan.nama}</p>
              <p className="mb-2">Kampung {tersimpan.kampung} · Kecamatan {tersimpan.kecamatan}</p>
              <KodeQR teks={tersimpan.nomor} label={`Kode QR kartu anggota ${tersimpan.nomor}`} />
              <p className="mt-1 font-mono text-xl font-bold tracking-wider">{tersimpan.nomor}</p>
            </section>
            <div className="grid gap-3 print:hidden">
              <Tombol onClick={() => pindah(`/transaksi/${tersimpan.id}`)}><ShoppingBasket aria-hidden /> Catat transaksi untuk warga ini</Tombol>
              <Tombol varian="kedua" onClick={() => window.print()}><Printer aria-hidden /> Cetak kartu</Tombol>
              <Tombol varian="kedua" onClick={ulang}>Daftar warga lain</Tombol>
            </div>
          </>
        )}
      </main>
    </>
  );
}
