// Staff shell (F7): sidebar navigation, one shared state subscription, the district filter, and route choice.
import { useEffect, useState, type ComponentType } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { ClipboardList, LayoutDashboard, LogOut, RadioTower, RefreshCw, Tags, Truck, Users, Wallet, type LucideIcon } from "lucide-react";
import type { Kecamatan, Peran, Sesi, StatusServer } from "../../../shared/types.ts";
import { KECAMATAN } from "../../../shared/types.ts";
import Sinkron from "../lapangan/Sinkron.tsx";
import Terima from "../lapangan/Terima.tsx";
import { api } from "../lib/api.ts";
import { DITOLAK, db } from "../lib/db.ts";
import { useKeadaan } from "../lib/keadaan.ts";
import { pindah, useRute } from "../lib/rute.ts";
import { keluar } from "../lib/sesi.ts";
import { BadgeKoneksi, Daftar, RingkasanGalat, cx } from "../ui.tsx";
import type { PropHalaman } from "./bagian.tsx";
import InputData from "./InputData.tsx";
import KelolaPengguna from "./KelolaPengguna.tsx";
import Ringkasan from "./Ringkasan.tsx";
import StatusNode from "./StatusNode.tsx";
import TabelPengiriman from "./TabelPengiriman.tsx";
import TabelTarif from "./TabelTarif.tsx";
import UmurBayar from "./UmurBayar.tsx";

// `peran` limits a page to those roles; servers enforce the same permissions on every write.
const HALAMAN: { rute: string; label: string; ikon: LucideIcon; isi: ComponentType<PropHalaman>; peran?: Peran[] }[] = [
  { rute: "/", label: "Ringkasan", ikon: LayoutDashboard, isi: Ringkasan },
  { rute: "/pengiriman", label: "Pengiriman", ikon: Truck, isi: TabelPengiriman },
  { rute: "/pembayaran", label: "Pembayaran", ikon: Wallet, isi: UmurBayar },
  { rute: "/data", label: "Input data", ikon: ClipboardList, isi: InputData, peran: ["keuangan", "logistik"] },
  { rute: "/tarif", label: "Tarif", ikon: Tags, isi: TabelTarif },
  { rute: "/node", label: "Node", ikon: RadioTower, isi: StatusNode },
  { rute: "/pengguna", label: "Pengguna", ikon: Users, isi: KelolaPengguna, peran: ["admin"] },
];

/** Server status, refreshed every minute; null while unreachable. */
function useStatusServer(): StatusServer | null {
  const [status, setStatus] = useState<StatusServer | null>(null);
  useEffect(() => {
    const ambil = () => void api<StatusServer>("/api/status").then(setStatus, () => setStatus(null));
    ambil();
    const t = setInterval(ambil, 60_000);
    return () => clearInterval(t);
  }, []);
  return status;
}

/** Dashboard for keuangan, logistik, manajemen and admin. */
export default function Dashboard({ sesi }: { sesi: Sesi }) {
  const rute = useRute();
  const k = useKeadaan();
  const status = useStatusServer();
  const [kecamatan, setKecamatan] = useState<Kecamatan | null>(null);
  const [galat, setGalat] = useState<string>();
  const ditolak = useLiveQuery(() => db.peristiwa.where("status").equals(DITOLAK).count(), [], 0);

  const { peran, nama } = sesi.pengguna;
  if (rute === "/sinkron") return <Sinkron />;
  if (rute === "/terima" && peran === "logistik") return <Terima sesi={sesi} />;

  const menu = HALAMAN.filter((h) => !h.peran || h.peran.includes(peran));
  const aktif = menu.find((h) => h.rute === rute) ?? menu[0];
  const Isi = aktif.isi;
  const saring = <Daftar id="kecamatan" label="Kecamatan" value={kecamatan ?? ""} onChange={(e) => setKecamatan((e.target.value || null) as Kecamatan | null)}
    opsi={[{ nilai: "", label: "Semua kecamatan" }, ...KECAMATAN.map((x) => ({ nilai: x, label: `Kecamatan ${x}` }))]} />;

  const tautan = "flex min-h-12 items-center gap-3 whitespace-nowrap rounded-lg px-3 font-semibold";
  return (
    <div className="lg:grid lg:min-h-dvh lg:grid-cols-[15rem_1fr]">
      <header className="bg-utama p-3 text-white lg:p-4">
        <div className="lg:sticky lg:top-4">
          <h1 className="px-3 text-xl font-bold">PapuaLogistik</h1>
          <p className="mb-3 px-3 text-base">{nama}</p>
          <nav aria-label="Menu dashboard" className="flex gap-1 overflow-x-auto lg:flex-col">
            {menu.map((h) => (
              <a key={h.rute} href={`#${h.rute}`} aria-current={h === aktif ? "page" : undefined}
                className={cx(tautan, h === aktif ? "bg-kartu text-utama" : "hover:bg-utama-gelap")}><h.ikon aria-hidden size={20} />{h.label}</a>
            ))}
            <a href="#/sinkron" className={cx(tautan, "hover:bg-utama-gelap")}><RefreshCw aria-hidden size={20} />Sinkron</a>
            <button onClick={() => keluar().catch((e: Error) => setGalat(e.message))} className={cx(tautan, "hover:bg-utama-gelap")}><LogOut aria-hidden size={20} />Keluar</button>
          </nav>
        </div>
      </header>
      <main className="min-w-0 p-4 lg:p-8">
        <div className="mx-auto max-w-6xl">
          <div className="mb-4 flex flex-wrap items-center gap-x-4"><BadgeKoneksi />
            {status?.peran === "node" && <p>Terhubung ke node Kecamatan {status.kecamatan}: hanya data kecamatan ini yang tampil.</p>}
          </div>
          <RingkasanGalat galat={galat ? [{ pesan: galat }] : []} />
          {ditolak > 0 && <p role="alert" className="mb-4 rounded-lg bg-bahaya-latar p-3 font-semibold text-bahaya">
            {ditolak} catatan Anda ditolak server. <button className="min-h-12 underline" onClick={() => pindah("/sinkron")}>Lihat alasannya</button></p>}
          {k.lengkap ? <Isi k={k} sesi={sesi} kecamatan={kecamatan} saring={saring} status={status} />
            : <p role="status" className="text-lg">Mengunduh data… Angka tampil setelah semua data diterima.</p>}
        </div>
      </main>
    </div>
  );
}
