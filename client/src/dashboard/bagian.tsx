// Small pieces shared by the dashboard pages: formatting, page heading, table shell, progress track.
import type { ReactNode } from "react";
import type { Kecamatan, Sesi, StatusServer } from "../../../shared/types.ts";
import type { Keadaan } from "../../../shared/rumus.ts";
import { cx, type Nada } from "../ui.tsx";

/** What every dashboard page receives from the shell. */
export interface PropHalaman {
  k: Keadaan;
  sesi: Sesi;
  kecamatan: Kecamatan | null; // current filter, null = all districts
  saring: ReactNode; // the filter control, placed by pages it applies to
  status: StatusServer | null; // null while unreachable
}

const HARI_MS = 86_400_000;

/** "2026-12-15" -> "15 Des 2026". */
export const tanggal = (ymd: string) =>
  new Date(`${ymd}T00:00:00Z`).toLocaleDateString("id-ID", { dateStyle: "medium", timeZone: "UTC" });
/** Whole days from one calendar date to another. */
export const selisihHari = (dari: string, sampai: string) => Math.round((Date.parse(sampai) - Date.parse(dari)) / HARI_MS);
/** Whole days since an ISO time (age of a bill). */
export const umur = (iso: string) => Math.floor((Date.now() - Date.parse(iso)) / HARI_MS);
/** Number with Indonesian separators. */
export const angka = (n: number) => n.toLocaleString("id-ID");

/** Page title, one-line explanation and optional controls on the right. */
export function Kepala({ judul, ket, children }: { judul: string; ket: ReactNode; children?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="max-w-2xl"><h2 className="text-2xl font-bold">{judul}</h2><p className="text-redup">{ket}</p></div>
      {children}
    </div>
  );
}

/** White card with a heading. */
export function Kartu({ judul, children, className }: { judul: string; children: ReactNode; className?: string }) {
  return (
    <section className={cx("rounded-xl border border-garis bg-kartu p-5", className)}>
      <h3 className="mb-3 text-lg font-bold">{judul}</h3>
      {children}
    </section>
  );
}

export interface Kolom { judul: string; kanan?: boolean }

/** Data table that scrolls sideways on narrow screens instead of squeezing its columns. */
export function Tabel({ nama, kolom, children, kosong }: { nama: string; kolom: Kolom[]; children: ReactNode[]; kosong: string }) {
  return (
    <div tabIndex={0} role="region" aria-label={nama} className="overflow-x-auto rounded-xl border border-garis bg-kartu">
      <table className="bernomor w-full text-base tabular-nums [&_td]:px-3 [&_td]:py-2 [&_th]:px-3 [&_th]:py-2">
        <caption className="sr-only">{nama}</caption>
        <thead className="border-b border-garis bg-latar">
          <tr>{kolom.map((c) => <th key={c.judul} scope="col" className={cx("whitespace-nowrap font-semibold", c.kanan ? "text-right" : "text-left")}>{c.judul}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-garis">
          {children.length ? children : <tr className="kosong"><td colSpan={kolom.length + 1} className="text-redup">{kosong}</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

const ISI: Record<Nada, string> = {
  sukses: "bg-sukses-latar [&>span]:bg-sukses", info: "bg-info-latar [&>span]:bg-info", waspada: "bg-waspada-latar [&>span]:bg-waspada",
  bahaya: "bg-bahaya-latar [&>span]:bg-bahaya", netral: "bg-garis [&>span]:bg-redup",
};

/** Thin progress track; the unfilled part is a lighter step of the same colour. The text beside it carries the value. */
export function Lintasan({ persen, nada, label }: { persen: number; nada: Nada; label: string }) {
  const p = Math.max(0, Math.min(100, persen));
  return (
    <div role="meter" aria-label={label} aria-valuenow={Math.round(p)} aria-valuemin={0} aria-valuemax={100}
      className={cx("h-2 overflow-hidden rounded-full", ISI[nada])}>
      <span className="block h-full rounded-full" style={{ width: `${p}%` }} />
    </div>
  );
}
