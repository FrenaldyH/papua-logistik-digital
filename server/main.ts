// CLI entry. Examples:
//   node server/main.ts --peran pusat --port 4000
//   node server/main.ts --peran node --kecamatan A --port 4001 --hulu http://localhost:4000
import { parseArgs } from "node:util";
import { fileURLToPath } from "node:url";
import { bukaDb } from "./db.ts";
import { buatServer } from "./app.ts";
import type { Kecamatan } from "../shared/types.ts";
import { KECAMATAN } from "../shared/types.ts";

const { values: a } = parseArgs({
  options: {
    peran: { type: "string", default: "pusat" },
    port: { type: "string" },
    kecamatan: { type: "string" },
    hulu: { type: "string", default: "http://localhost:4000" },
    data: { type: "string" },
    interval: { type: "string", default: "60" }, // seconds between node -> central syncs
  },
});

const peran = a.peran === "node" ? "node" : "pusat";
const kecamatan = a.kecamatan?.toUpperCase() as Kecamatan | undefined;
if (peran === "node" && !KECAMATAN.includes(kecamatan!)) {
  console.error("Node butuh --kecamatan A, B, atau C");
  process.exit(1);
}

// The shared node key must be set in production; the dev default is printed loudly.
const kunciNode = process.env.KUNCI_NODE ?? "kunci-dev-ganti-saat-produksi";
if (!process.env.KUNCI_NODE) console.warn("[peringatan] KUNCI_NODE belum di-set, memakai kunci pengembangan");

const nama = peran === "pusat" ? "pusat" : `node-${kecamatan!.toLowerCase()}`;
const dbPath = a.data ?? fileURLToPath(new URL(`./data/${nama}.sqlite`, import.meta.url));
const port = Number(a.port ?? (peran === "pusat" ? 4000 : 4000 + KECAMATAN.indexOf(kecamatan!) + 1));

const { server, sinkronSekarang } = buatServer({
  peran,
  db: bukaDb(dbPath),
  kunciNode,
  kecamatan,
  hulu: a.hulu,
  intervalSinkronMs: Number(a.interval) * 1000,
  distDir: fileURLToPath(new URL("../dist", import.meta.url)),
});

server.listen(port, () => {
  console.log(`[${nama}] siap di http://localhost:${port}  (data: ${dbPath})`);
  if (peran === "node") sinkronSekarang().catch((e: Error) => console.warn(`[${nama}] pusat belum terjangkau: ${e.message}`));
});
