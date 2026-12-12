// UI primitives. Forms follow GOV.UK patterns (error summary, label + hint + inline error, tags);
// field navigation follows low-literacy guidance (big icon + label tiles, connection always visible).
// Status is never shown by colour alone: every tag carries an icon and a word.
import { useEffect, useId, useRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from "react";
import { ArrowLeft, CircleAlert, CircleCheck, CloudOff, Info, LoaderCircle, Minus, RefreshCw, TriangleAlert, Wifi, WifiOff } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useStatusSinkron, sinkron } from "./lib/sync.ts";
import { useJumlahDitolak, useJumlahTertunda } from "./lib/keadaan.ts";
import { pindah } from "./lib/rute.ts";

/** Join class names, skipping falsy ones. */
export const cx = (...xs: (string | false | null | undefined)[]) => xs.filter(Boolean).join(" ");

const VARIAN = {
  utama: "bg-utama text-white hover:bg-utama-gelap",
  kedua: "bg-kartu text-teks border-2 border-garis hover:border-redup",
  bahaya: "bg-bahaya text-white hover:opacity-90",
} as const;

/** Button with a 48px minimum touch target. */
export function Tombol({ varian = "utama", className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { varian?: keyof typeof VARIAN }) {
  return (
    <button
      {...p}
      className={cx("inline-flex min-h-12 items-center justify-center gap-2 rounded-lg px-5 text-lg font-semibold",
        "disabled:cursor-not-allowed disabled:opacity-60", VARIAN[varian], className)}
    />
  );
}

const NADA = {
  sukses: { kelas: "bg-sukses-latar text-sukses", ikon: CircleCheck },
  waspada: { kelas: "bg-waspada-latar text-waspada", ikon: TriangleAlert },
  bahaya: { kelas: "bg-bahaya-latar text-bahaya", ikon: CircleAlert },
  info: { kelas: "bg-info-latar text-info", ikon: Info },
  netral: { kelas: "bg-latar text-redup", ikon: Minus },
} as const;
export type Nada = keyof typeof NADA;

/** Status tag: tinted background, dark text, icon + label. */
export function Tag({ nada, ikon, children, className }: { nada: Nada; ikon?: LucideIcon; children: ReactNode; className?: string }) {
  const Ikon = ikon ?? NADA[nada].ikon;
  return (
    <span className={cx("inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-base font-semibold", NADA[nada].kelas, className)}>
      <Ikon aria-hidden size={18} />
      {children}
    </span>
  );
}

/** GOV.UK error summary: focused on appear, each error links to its field. */
export function RingkasanGalat({ galat }: { galat: { id?: string; pesan: string }[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const judul = useId(); // two forms can show a summary on the same page
  useEffect(() => { if (galat.length) ref.current?.focus(); }, [galat]);
  if (!galat.length) return null;
  return (
    <div ref={ref} tabIndex={-1} role="alert" aria-labelledby={judul}
      className="mb-6 rounded-lg border-4 border-bahaya bg-kartu p-4 outline-none">
      <h2 id={judul} className="text-xl font-bold">Ada yang perlu diperbaiki</h2>
      <ul className="mt-2 list-none space-y-1">
        {galat.map((g) => (
          <li key={g.pesan}>
            {g.id ? <a href={`#${g.id}`} onClick={(ev) => { ev.preventDefault(); document.getElementById(g.id!)?.focus(); }}
              className="font-semibold text-bahaya underline">{g.pesan}</a> : <span className="font-semibold text-bahaya">{g.pesan}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Labelled input with optional hint and inline error (GOV.UK text input pattern). */
export function Isian({ id, label, petunjuk, galat, className, ...p }:
  InputHTMLAttributes<HTMLInputElement> & { id: string; label: string; petunjuk?: string; galat?: string }) {
  const terkait = cx(petunjuk && `${id}-petunjuk`, galat && `${id}-galat`) || undefined;
  return (
    <div className={cx("mb-5", galat && "border-l-4 border-bahaya pl-4")}>
      <label htmlFor={id} className="block text-lg font-semibold">{label}</label>
      {petunjuk && <p id={`${id}-petunjuk`} className="text-redup">{petunjuk}</p>}
      {galat && <p id={`${id}-galat`} className="font-semibold text-bahaya"><span className="sr-only">Galat: </span>{galat}</p>}
      <input id={id} aria-describedby={terkait} aria-invalid={!!galat || undefined} {...p}
        className={cx("mt-1 block min-h-12 w-full rounded-lg border-2 bg-kartu px-3 text-lg",
          galat ? "border-bahaya" : "border-teks", className)} />
    </div>
  );
}

/** Labelled native select, same look and error pattern as Isian. */
export function Daftar({ id, label, galat, opsi, className, ...p }:
  SelectHTMLAttributes<HTMLSelectElement> & { id: string; label: string; galat?: string; opsi: { nilai: string; label: string }[] }) {
  return (
    <div className={cx("mb-5", galat && "border-l-4 border-bahaya pl-4", className)}>
      <label htmlFor={id} className="block text-lg font-semibold">{label}</label>
      {galat && <p id={`${id}-galat`} className="font-semibold text-bahaya"><span className="sr-only">Galat: </span>{galat}</p>}
      <select id={id} aria-describedby={galat ? `${id}-galat` : undefined} aria-invalid={!!galat || undefined} {...p}
        className={cx("mt-1 block min-h-12 w-full rounded-lg border-2 bg-kartu px-3 text-lg", galat ? "border-bahaya" : "border-teks")}>
        {opsi.map((o) => <option key={o.nilai} value={o.nilai}>{o.label}</option>)}
      </select>
    </div>
  );
}

/** Radio group with a fieldset legend (GOV.UK radios): large targets, one question. */
export function Pilihan<T extends string>({ id, legend, petunjuk, opsi, nilai, onChange, galat }: {
  id: string; legend: string; petunjuk?: string; opsi: { nilai: T; label: string; ket?: string }[];
  nilai: T | undefined; onChange: (v: T) => void; galat?: string;
}) {
  return (
    <fieldset className={cx("mb-5", galat && "border-l-4 border-bahaya pl-4")} aria-describedby={galat ? `${id}-galat` : undefined}>
      <legend className="mb-1 text-lg font-semibold">{legend}</legend>
      {petunjuk && <p className="mb-2 text-redup">{petunjuk}</p>}
      {galat && <p id={`${id}-galat`} className="font-semibold text-bahaya"><span className="sr-only">Galat: </span>{galat}</p>}
      <div className="space-y-2">
        {opsi.map((o, i) => (
          <label key={o.nilai} className={cx("flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border-2 bg-kartu px-3 py-2",
            nilai === o.nilai ? "border-utama" : "border-garis")}>
            <input type="radio" id={i === 0 ? id : undefined} name={id} value={o.nilai} checked={nilai === o.nilai}
              onChange={() => onChange(o.nilai)} className="size-6 accent-utama" />
            <span><span className="block text-lg">{o.label}</span>{o.ket && <span className="text-redup">{o.ket}</span>}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** "Check your answers" list (GOV.UK summary list) with a change link per row. */
export function DaftarPeriksa({ baris }: { baris: { label: string; nilai: ReactNode; ubah?: () => void }[] }) {
  return (
    <dl className="mb-6 divide-y divide-garis rounded-lg border border-garis bg-kartu">
      {baris.map((b) => (
        <div key={b.label} className="flex items-start gap-3 p-3">
          <div className="flex-1">
            <dt className="font-semibold">{b.label}</dt>
            <dd className="text-lg">{b.nilai}</dd>
          </div>
          {b.ubah && <button type="button" onClick={b.ubah} className="min-h-12 px-2 font-semibold text-utama underline">
            Ubah<span className="sr-only"> {b.label.toLowerCase()}</span></button>}
        </div>
      ))}
    </dl>
  );
}

/** Confirmation panel shown after a successful save (GOV.UK panel). */
export function PanelSelesai({ judul, children }: { judul: string; children?: ReactNode }) {
  return (
    <div role="status" className="mb-6 rounded-xl bg-sukses p-5 text-center text-white">
      <CircleCheck aria-hidden size={40} className="mx-auto mb-2" />
      <h2 className="text-2xl font-bold">{judul}</h2>
      {children && <div className="mt-2 text-lg">{children}</div>}
    </div>
  );
}

/** Large icon + label tile for the home menu. */
export function Petak({ ikon: Ikon, label, keterangan, onClick }: { ikon: LucideIcon; label: string; keterangan?: string; onClick: () => void }) {
  return (
    <button onClick={onClick}
      className="flex min-h-32 flex-col items-center justify-center gap-2 rounded-2xl border-2 border-garis bg-kartu p-4 text-center shadow-sm hover:border-utama active:bg-latar">
      <span className="grid size-14 place-items-center rounded-full bg-utama text-white"><Ikon aria-hidden size={30} /></span>
      <span className="text-lg font-bold leading-tight">{label}</span>
      {keterangan && <span className="text-sm text-redup">{keterangan}</span>}
    </button>
  );
}

/** Top bar with an optional back button. */
export function BilahAtas({ judul, kembali, kanan }: { judul: string; kembali?: () => void; kanan?: ReactNode }) {
  return (
    <header className="sticky top-0 z-10 flex min-h-14 items-center gap-2 bg-utama px-2 text-white print:hidden">
      {kembali && (
        <button onClick={kembali} aria-label="Kembali" className="grid size-12 place-items-center rounded-lg hover:bg-utama-gelap">
          <ArrowLeft aria-hidden />
        </button>
      )}
      <h1 className={cx("flex-1 truncate text-xl font-bold", !kembali && "pl-2")}>{judul}</h1>
      {kanan}
    </header>
  );
}

/** Always-visible connection and pending-upload badge; tapping it syncs now. */
export function BadgeKoneksi() {
  const s = useStatusSinkron();
  const n = useJumlahTertunda();
  const [nada, Ikon, teks]: [Nada, LucideIcon, string] =
    !s.online ? ["waspada", WifiOff, n ? `Offline · ${n} belum terkirim` : "Offline · data tersimpan"]
    : s.sedang ? ["info", LoaderCircle, "Menyinkronkan…"]
    : s.galat ? ["waspada", CloudOff, n ? `Server tak terjangkau · ${n} belum terkirim` : "Server tak terjangkau"]
    : n ? ["info", RefreshCw, `${n} belum terkirim`]
    : ["sukses", Wifi, "Online · semua terkirim"];
  return (
    <button onClick={() => sinkron()} aria-live="polite" title="Ketuk untuk sinkron sekarang" className="min-h-12">
      <Tag nada={nada} ikon={Ikon} className={s.sedang ? "[&>svg]:animate-spin" : undefined}>{teks}</Tag>
    </button>
  );
}

/** Shown on both home screens while refused records exist: the green badge alone would suggest all is well. */
export function PeringatanDitolak() {
  const n = useJumlahDitolak();
  if (!n) return null;
  return (
    <p role="alert" className="my-3 rounded-lg bg-bahaya-latar p-3 font-semibold text-bahaya">
      {n} catatan Anda ditolak server. <button className="min-h-12 underline" onClick={() => pindah("/sinkron")}>Lihat alasannya</button>
    </p>
  );
}
