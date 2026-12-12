// Starts several processes with prefixed logs:
//   node scripts/dev.ts          development: central server + Kecamatan A node + Vite dev server
//   node scripts/dev.ts --demo   the built app on all four servers: central + nodes A, B and C
// Ctrl+C (or any process exiting) stops all of them so no port stays occupied.
import { spawn, spawnSync, type ChildProcess } from "node:child_process";

const demo = process.argv.includes("--demo");

/** Command line of one district node that syncs to central every 15 seconds. */
const node = (k: string): [string, string[]] =>
  [`node-${k.toLowerCase()}`, ["server/main.ts", "--peran", "node", "--kecamatan", k, "--interval", "15"]];

const PROSES: [string, string[]][] = [
  ["pusat ", ["server/main.ts", "--peran", "pusat"]],
  node("A"),
  ...(demo ? [node("B"), node("C")] : [["vite  ", ["node_modules/vite/bin/vite.js", "--host"]] as [string, string[]]]),
];

const anak: ChildProcess[] = [];

/** Stop every child process, then exit. */
function hentikan(kode = 0): void {
  for (const c of anak) if (c.exitCode === null) c.kill("SIGTERM");
  process.exit(kode);
}

// First run: fill the empty database. With data present the seed script only says so and changes nothing.
if (demo) spawnSync(process.execPath, ["server/seed.ts"], { stdio: "inherit" });

for (const [nama, args] of PROSES) {
  const c = spawn(process.execPath, args, { stdio: ["ignore", "pipe", "pipe"] });
  const tulis = (buf: Buffer) => buf.toString().split("\n").filter(Boolean).forEach((l) => console.log(`[${nama}] ${l}`));
  c.stdout!.on("data", tulis);
  c.stderr!.on("data", tulis);
  c.on("exit", (kode) => { console.log(`[${nama}] berhenti (kode ${kode})`); hentikan(kode ?? 1); });
  anak.push(c);
}

if (demo) console.log(`
Demo PapuaLogistik (PIN semua akun: 123456, Ctrl+C untuk berhenti)
  Dashboard     http://localhost:4000   manajemen, keuangan, logistik, admin
  Kecamatan A   http://localhost:4001   kader.a, agen.a, toko.a
  Kecamatan B   http://localhost:4002   kader.b, agen.b, toko.b
  Kecamatan C   http://localhost:4003   kader.c, agen.c, toko.c
`);

process.on("SIGINT", () => hentikan());
process.on("SIGTERM", () => hentikan());
