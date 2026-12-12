// Top-level screen choice: login, field app (kader/agen/toko) or management dashboard (staff roles).
import type { Sesi } from "../../shared/types.ts";
import { useSesi } from "./lib/sesi.ts";
import { useMulaiDariAtas, useRute } from "./lib/rute.ts";
import Login from "./Login.tsx";
import Beranda, { MENU_PERAN } from "./lapangan/Beranda.tsx";
import RegistrasiWarga from "./lapangan/RegistrasiWarga.tsx";
import Transaksi from "./lapangan/Transaksi.tsx";
import Pembayaran from "./lapangan/Pembayaran.tsx";
import Pengiriman from "./lapangan/Pengiriman.tsx";
import Terima from "./lapangan/Terima.tsx";
import Riwayat from "./lapangan/Riwayat.tsx";
import Sinkron from "./lapangan/Sinkron.tsx";
import Dashboard from "./dashboard/Dashboard.tsx";

/** Field app router. A screen opens only if the role's menu contains it; anything else shows home. */
function AppLapangan({ sesi }: { sesi: Sesi }) {
  const rute = useRute();
  const [, bagian, param] = rute.split("/"); // "/transaksi/<wargaId>" -> ["", "transaksi", "<wargaId>"]
  if (!(MENU_PERAN[sesi.pengguna.peran] ?? []).includes(bagian)) return <Beranda sesi={sesi} />;
  switch (bagian) {
    case "warga": return <RegistrasiWarga sesi={sesi} />;
    case "transaksi": return <Transaksi key={param ?? ""} sesi={sesi} wargaIdAwal={param} />;
    case "pembayaran": return <Pembayaran sesi={sesi} />;
    case "pengiriman": return <Pengiriman sesi={sesi} />;
    case "terima": return <Terima sesi={sesi} />;
    case "riwayat": return <Riwayat sesi={sesi} />;
    case "sinkron": return <Sinkron />;
    default: return <Beranda sesi={sesi} />;
  }
}

/** Shown on plain http:// addresses: browsers disable offline mode, camera and secure ids there. */
function ButuhHttps() {
  return (
    <main className="mx-auto max-w-md p-6 text-lg">
      <h1 className="mb-4 text-3xl font-bold">Alamat ini tidak aman</h1>
      <p className="mb-4">Di alamat <strong className="break-all">{location.origin}</strong>, browser mematikan mode offline dan kamera. Catatan Anda tidak bisa disimpan.</p>
      <p>Buka aplikasi lewat alamat yang diawali <strong>https://</strong>. Minta alamatnya ke admin koperasi.</p>
    </main>
  );
}

/** Root component. */
export default function App() {
  const sesi = useSesi();
  useMulaiDariAtas(useRute());
  if (!window.isSecureContext) return <ButuhHttps />;
  if (sesi === undefined) return null; // first IndexedDB read, a few milliseconds
  if (sesi === null) return <Login />;
  return MENU_PERAN[sesi.pengguna.peran] ? <AppLapangan sesi={sesi} /> : <Dashboard sesi={sesi} />;
}
