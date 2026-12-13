// HTTP server for both roles. Central ("pusat") serves the dashboard and accepts node sync;
// a district node serves the field devices of one kecamatan and syncs upward on a timer (ADR-1, ADR-6).
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize, sep } from "node:path";
import type { Db } from "./db.ts";
import { bacaMeta, daftarPengguna, tulisMeta } from "./db.ts";
import { cocokKunci, login, penggunaDariToken, terkunci } from "./auth.ts";
import { aturPengguna } from "./pengguna.ts";
import { periksaBentuk, periksaIzin } from "./validasi.ts";
import { ambilSejak, periksaKoreksi, HALAMAN, simpan, sinkronHulu, tertunda } from "./sync.ts";
import type {
  BalasanNode, BalasanSinkron, Jenis, Kecamatan, Peristiwa, PenggunaNode, PermintaanNode, PermintaanSinkron,
  PenggunaAdmin, Peran, StatusServer,
} from "../shared/types.ts";
import { KECAMATAN } from "../shared/types.ts";

export interface OpsiServer {
  peran: "pusat" | "node";
  db: Db;
  kunciNode: string; // shared secret between nodes and central
  kecamatan?: Kecamatan; // node only
  hulu?: string; // node only: central base URL
  intervalSinkronMs?: number; // node only: 0 disables the timer (tests)
  distDir?: string; // built PWA to serve; omitted = API only
}

/** Error carrying an HTTP status and a user-facing Indonesian message. */
class HttpError extends Error {
  status: number;
  constructor(status: number, pesan: string) {
    super(pesan);
    this.status = status;
  }
}

const BATAS_BODY = 4_000_000; // bytes; a full page of events is far below this

/** Read and parse a JSON body with a size limit. */
async function bacaJson(req: IncomingMessage): Promise<unknown> {
  const potong: Buffer[] = [];
  let n = 0;
  for await (const c of req as AsyncIterable<Buffer>) {
    n += c.length;
    if (n > BATAS_BODY) throw new HttpError(413, "Data terlalu besar");
    potong.push(c);
  }
  try {
    return JSON.parse(Buffer.concat(potong).toString("utf8"));
  } catch {
    throw new HttpError(400, "Format data tidak valid");
  }
}

/** Send a JSON response. */
function json(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  res.end(JSON.stringify(body));
}

/** Validate the cursor/events part shared by both sync requests. A cursor from another database restarts at 0. */
function bacaPermintaan(body: unknown, idServer: string): PermintaanSinkron {
  const b = body as Partial<PermintaanSinkron>;
  if (!Number.isInteger(b?.cursor) || (b.cursor as number) < 0) throw new HttpError(400, "cursor tidak valid");
  if (!Array.isArray(b.peristiwa) || b.peristiwa.length > HALAMAN * 2) throw new HttpError(400, "daftar peristiwa tidak valid");
  // No id = an app version from before this field, still cached on a phone. Restarting it would loop forever.
  const milikSini = b.server === undefined || b.server === idServer;
  return { ...(b as PermintaanSinkron), cursor: milikSini ? b.cursor as number : 0 };
}

// Data minimisation (N5): a village shop only needs shipments, not residents, transactions or payments.
const TERSEMBUNYI_UNTUK_TOKO = new Set<Jenis>(["warga", "transaksi", "pelunasan", "hitungFisik", "biayaOperasional"]);

// Staff only need aggregates (N5): residents reach their browsers as member numbers, without name or phone.
const TANPA_IDENTITAS = new Set<Peran>(["keuangan", "logistik", "manajemen"]);

/** Reduce events to what a role may see. Ids stay intact, so KPIs are unaffected. */
function saringUntuk(peran: Peran, list: Peristiwa[]): Peristiwa[] {
  if (peran === "toko") return list.filter((e) => !TERSEMBUNYI_UNTUK_TOKO.has(e.jenis));
  if (!TANPA_IDENTITAS.has(peran)) return list;
  return list.map((e) => (e.jenis === "warga" ? { ...e, data: { ...e.data, nama: e.data.nomor, hp: undefined } } : e));
}

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml",
  ".png": "image/png", ".webmanifest": "application/manifest+json", ".json": "application/json", ".ico": "image/x-icon",
};

/** Create the server. Returns it unstarted plus a manual upward-sync trigger (node) and a stop function. */
export function buatServer(o: OpsiServer): { server: Server; sinkronSekarang: () => Promise<unknown>; berhenti: () => void } {
  const { db } = o;
  const idServer = bacaMeta(db, "idServer")!;
  const kecamatanServer = o.peran === "node" ? o.kecamatan! : null;

  // Upward sync with an in-flight guard so timer and manual trigger never overlap.
  let berjalan: Promise<unknown> | null = null;
  const sinkronSekarang = () => {
    if (o.peran !== "node") return Promise.resolve(null);
    berjalan ??= sinkronHulu(db, { hulu: o.hulu!, kecamatan: o.kecamatan!, kunci: o.kunciNode })
      .catch((err: Error) => { tulisMeta(db, "galatHulu", err.message); throw err; })
      .finally(() => { berjalan = null; });
    return berjalan;
  };
  const timer = o.peran === "node" && o.intervalSinkronMs
    ? setInterval(() => sinkronSekarang().catch(() => {}), o.intervalSinkronMs) : null;

  /** Resolve the bearer token or fail with 401. */
  const wajibLogin = (req: IncomingMessage): PenggunaNode => {
    const token = req.headers.authorization?.replace(/^Bearer /, "");
    const p = penggunaDariToken(db, token);
    if (!p) throw new HttpError(401, "Sesi berakhir, silakan masuk lagi");
    return p;
  };

  /** Route API requests. */
  async function api(req: IncomingMessage, res: ServerResponse, path: string): Promise<void> {
    // Public: the login screen names which server this address belongs to.
    if (req.method === "GET" && path === "/api/info") return json(res, 200, { peran: o.peran, kecamatan: kecamatanServer });

    if (req.method === "POST" && path === "/api/login") {
      const b = (await bacaJson(req)) as { id?: unknown; pin?: unknown };
      if (typeof b?.id !== "string" || typeof b.pin !== "string") throw new HttpError(400, "Isi nama pengguna dan PIN");
      const sesi = login(db, b.id.trim().toLowerCase(), b.pin);
      if (!sesi) throw new HttpError(401, terkunci(b.id) ? "Terlalu banyak percobaan. Coba lagi 5 menit lagi" : "Nama pengguna atau PIN salah");
      return json(res, 200, sesi);
    }

    if (req.method === "POST" && path === "/api/sync") {
      const p = wajibLogin(req);
      const b = bacaPermintaan(await bacaJson(req), idServer);
      const ok: Peristiwa[] = [];
      const ditolak: BalasanSinkron["ditolak"] = [];
      for (const e of b.peristiwa) {
        const alasan = periksaBentuk(e) ?? periksaIzin(e as Peristiwa, p, kecamatanServer);
        if (alasan) ditolak.push({ id: String((e as { id?: unknown })?.id ?? "?"), alasan });
        else ok.push(e as Peristiwa);
      }
      const diterima = simpan(db, ok.filter((e) => e.jenis !== "koreksi"), "lokal");
      // Corrections last and one by one: each may depend on a record or a correction from this same upload.
      for (const e of ok.filter((x) => x.jenis === "koreksi")) {
        const alasan = periksaKoreksi(db, e, p);
        if (alasan) ditolak.push({ id: e.id, alasan });
        else diterima.push(...simpan(db, [e], "lokal"));
      }
      const lingkup = p.kecamatan ?? kecamatanServer ?? undefined;
      const hal = ambilSejak(db, b.cursor, lingkup);
      if (diterima.length && o.peran === "node") sinkronSekarang().catch(() => {}); // forward promptly when online
      return json(res, 200, { ...hal, server: idServer, peristiwa: saringUntuk(p.peran, hal.peristiwa), diterima, ditolak } satisfies BalasanSinkron);
    }

    if (req.method === "POST" && path === "/api/node/sync") {
      if (o.peran !== "pusat") throw new HttpError(404, "Bukan server pusat");
      if (!cocokKunci(req.headers["x-kunci-node"] as string | undefined, o.kunciNode)) throw new HttpError(403, "Kunci node salah");
      const raw = await bacaJson(req);
      const b = bacaPermintaan(raw, idServer) as PermintaanNode;
      if (!KECAMATAN.includes(b.kecamatan)) throw new HttpError(400, "kecamatan tidak valid");
      const ok: Peristiwa[] = [];
      const ditolak: BalasanSinkron["ditolak"] = [];
      for (const e of b.peristiwa) {
        // Events were permission-checked by the node; central re-checks shape and district scope.
        const alasan = periksaBentuk(e) ?? ((e as Peristiwa).kecamatan === b.kecamatan ? null : "di luar kecamatan node");
        if (alasan) ditolak.push({ id: String((e as { id?: unknown })?.id ?? "?"), alasan });
        else ok.push(e as Peristiwa);
      }
      const diterima = simpan(db, ok, "lokal");
      tulisMeta(db, `node:${b.kecamatan}:terakhir`, new Date().toISOString());
      const hal = ambilSejak(db, b.cursor, b.kecamatan);
      return json(res, 200, { ...hal, server: idServer, diterima, ditolak, pengguna: daftarPengguna(db, b.kecamatan) } satisfies BalasanNode);
    }

    if (req.method === "GET" && path === "/api/status") {
      wajibLogin(req);
      const jumlah = (db.prepare("SELECT COUNT(*) AS n FROM peristiwa").get() as { n: number }).n;
      return json(res, 200, {
        peran: o.peran,
        kecamatan: kecamatanServer,
        jumlahPeristiwa: jumlah,
        jumlahAgen: Object.fromEntries(KECAMATAN.map((k) =>
          [k, daftarPengguna(db, k).filter((u) => u.peran === "agen" && u.aktif).length])),
        ...(o.peran === "node"
          ? { tertunda: tertunda(db), terakhirSinkronHulu: bacaMeta(db, "terakhirSinkronHulu") ?? null, galatHulu: bacaMeta(db, "galatHulu") ?? null }
          : { node: Object.fromEntries(KECAMATAN.map((k) => [k, bacaMeta(db, `node:${k}:terakhir`) ?? null])) as StatusServer["node"] }),
      } satisfies StatusServer & Record<string, unknown>);
    }

    if (path === "/api/pengguna") {
      const admin = wajibLogin(req);
      if (admin.peran !== "admin") throw new HttpError(403, "Hanya admin yang mengelola pengguna");
      if (o.peran !== "pusat") throw new HttpError(404, "Pengguna hanya dikelola di server pusat");
      if (req.method === "POST") {
        const alasan = aturPengguna(db, await bacaJson(req), admin.id);
        if (alasan) throw new HttpError(400, alasan);
      }
      const daftar: PenggunaAdmin[] = daftarPengguna(db).map(({ pinHash: _, ...u }) => u);
      return json(res, 200, daftar);
    }

    if (req.method === "POST" && path === "/api/sinkron-hulu") {
      wajibLogin(req);
      if (o.peran !== "node") throw new HttpError(404, "Hanya untuk node kecamatan");
      try {
        return json(res, 200, await sinkronSekarang());
      } catch (err) {
        throw new HttpError(502, `Pusat tidak terjangkau: ${(err as Error).message}`);
      }
    }

    throw new HttpError(404, "Alamat tidak dikenal");
  }

  /** Serve the built PWA; unknown paths fall back to index.html (client-side routing). */
  async function statis(res: ServerResponse, path: string): Promise<void> {
    if (!o.distDir) throw new HttpError(404, "Tidak ada antarmuka di server ini");
    const aman = normalize(decodeURIComponent(path)).replace(/^(\.\.[/\\])+/, "");
    let file = join(o.distDir, aman);
    if (!file.startsWith(o.distDir + sep) && file !== o.distDir) throw new HttpError(403, "Akses ditolak");
    const ada = await stat(file).then((s) => s.isFile(), () => false);
    if (!ada) file = join(o.distDir, "index.html");
    const isi = await readFile(file).catch(() => {
      throw new HttpError(404, "Build belum ada: jalankan npm run build");
    });
    const ext = extname(file);
    const cache = ext === ".html" || file.endsWith("sw.js") ? "no-cache" : "public, max-age=31536000, immutable";
    res.writeHead(200, { "content-type": MIME[ext] ?? "application/octet-stream", "cache-control": cache });
    res.end(isi);
  }

  const server = createServer(async (req, res) => {
    const path = new URL(req.url ?? "/", "http://x").pathname;
    try {
      if (path.startsWith("/api/")) await api(req, res, path);
      else await statis(res, path);
    } catch (err) {
      const status = err instanceof HttpError ? err.status : 500;
      if (status === 500) console.error(err);
      if (!res.headersSent) json(res, status, { galat: status === 500 ? "Kesalahan server" : (err as Error).message });
    }
  });

  return { server, sinkronSekarang, berhenti: () => { if (timer) clearInterval(timer); server.close(); } };
}
