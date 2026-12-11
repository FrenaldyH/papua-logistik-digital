// Top-level screen choice: login, field app (kader/agen/toko) or management dashboard (staff roles).
import { useState } from "react";
import { Construction } from "lucide-react";
import type { Sesi } from "../../shared/types.ts";
import { useSesi, keluar } from "./lib/sesi.ts";
import { pindah, useRute } from "./lib/rute.ts";
import Login from "./Login.tsx";
import Beranda, { MENU, MENU_PERAN } from "./lapangan/Beranda.tsx";
import RegistrasiWarga from "./lapangan/RegistrasiWarga.tsx";
import Transaksi from "./lapangan/Transaksi.tsx";
import { BadgeKoneksi, BilahAtas, RingkasanGalat, Tag, Tombol } from "./ui.tsx";

/** Placeholder for screens built in later batches. */
function BelumTersedia({ judul }: { judul: string }) {
  return (
    <>
      <BilahAtas judul={judul} kembali={() => pindah("/")} />
      <main className="mx-auto max-w-md p-4">
        <Tag nada="info" ikon={Construction}>Belum tersedia</Tag>
        <p className="mt-3 text-lg">Layar ini sedang dibuat.</p>
      </main>
    </>
  );
}

/** Field app router. A screen opens only if the role's menu contains it. */
function AppLapangan({ sesi }: { sesi: Sesi }) {
  const rute = useRute();
  const boleh = MENU_PERAN[sesi.pengguna.peran] ?? [];
  const [, bagian, param] = rute.split("/"); // "/transaksi/<wargaId>" -> ["", "transaksi", "<wargaId>"]
  if (bagian === "warga" && boleh.includes("warga")) return <RegistrasiWarga sesi={sesi} />;
  if (bagian === "transaksi" && boleh.includes("transaksi")) return <Transaksi key={param ?? ""} sesi={sesi} wargaIdAwal={param} />;
  const menu = boleh.map((k) => MENU[k]).find((m) => m.rute === rute);
  if (menu) return <BelumTersedia judul={menu.label} />;
  return <Beranda sesi={sesi} />;
}

/** Temporary page for staff roles until the dashboard is built. */
function Dashboard({ sesi }: { sesi: Sesi }) {
  const [galat, setGalat] = useState<string | null>(null);
  return (
    <>
      <BilahAtas judul="Dashboard PapuaLogistik" />
      <main className="mx-auto max-w-3xl p-6">
        <RingkasanGalat galat={galat ? [{ pesan: galat }] : []} />
        <p className="text-2xl font-bold">Halo, {sesi.pengguna.nama}</p>
        <div className="my-4"><BadgeKoneksi /></div>
        <p className="mb-6 text-lg">Dashboard indikator MOV (M1–M5) sedang dibuat.</p>
        <Tombol varian="kedua" onClick={() => keluar().catch((e: Error) => setGalat(e.message))}>Keluar</Tombol>
      </main>
    </>
  );
}

/** Root component. */
export default function App() {
  const sesi = useSesi();
  if (sesi === undefined) return null; // first IndexedDB read, a few milliseconds
  if (sesi === null) return <Login />;
  return MENU_PERAN[sesi.pengguna.peran] ? <AppLapangan sesi={sesi} /> : <Dashboard sesi={sesi} />;
}
