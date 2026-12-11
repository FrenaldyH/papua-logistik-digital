// Development launcher: central server + Kecamatan A node + Vite dev server, with prefixed logs.
// Ctrl+C (or any process exiting) stops all three so no port stays occupied.
import { spawn, type ChildProcess } from "node:child_process";

const PROSES: [string, string[]][] = [
  ["pusat ", ["server/main.ts", "--peran", "pusat"]],
  ["node-a", ["server/main.ts", "--peran", "node", "--kecamatan", "A", "--interval", "15"]],
  ["vite  ", ["node_modules/vite/bin/vite.js", "--host"]],
];

const anak: ChildProcess[] = [];

/** Stop every child process, then exit. */
function hentikan(kode = 0): void {
  for (const c of anak) if (c.exitCode === null) c.kill("SIGTERM");
  process.exit(kode);
}

for (const [nama, args] of PROSES) {
  const c = spawn(process.execPath, args, { stdio: ["ignore", "pipe", "pipe"] });
  const tulis = (buf: Buffer) => buf.toString().split("\n").filter(Boolean).forEach((l) => console.log(`[${nama}] ${l}`));
  c.stdout!.on("data", tulis);
  c.stderr!.on("data", tulis);
  c.on("exit", (kode) => { console.log(`[${nama}] berhenti (kode ${kode})`); hentikan(kode ?? 1); });
  anak.push(c);
}

process.on("SIGINT", () => hentikan());
process.on("SIGTERM", () => hentikan());
