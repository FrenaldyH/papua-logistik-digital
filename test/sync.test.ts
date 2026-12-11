// End-to-end check of the two-tier sync: a real central server and a district node on random ports,
// in-memory databases. Covers login via replicated users, validation, idempotent upload and forwarding.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { bukaDb, simpanPengguna } from "../server/db.ts";
import { hashPin } from "../server/auth.ts";
import { buatServer } from "../server/app.ts";
import { semuaPeristiwa, simpan } from "../server/sync.ts";
import type { BalasanSinkron, Peristiwa, Sesi } from "../shared/types.ts";
import { barisTransaksi } from "../shared/rumus.ts";

const KUNCI = "kunci-uji";
const sekarang = new Date().toISOString();
const tarif = { barangId: "beras", hargaDasar: 14000, ongkosAngkut: 9000, komisiAgen: 1000, marginKoperasi: 500, diubahPada: sekarang };

// Central: two users and the published tariff.
const dbPusat = bukaDb(":memory:");
simpanPengguna(dbPusat, { id: "kader.a", nama: "Kader A", peran: "kader", kecamatan: "A", pinHash: hashPin("123456"), aktif: true });
simpanPengguna(dbPusat, { id: "toko.a", nama: "Toko A", peran: "toko", kecamatan: "A", pinHash: hashPin("654321"), aktif: true });
simpan(dbPusat, [{ id: "tarif-1", jenis: "tarif", data: tarif, kecamatan: null, petugasId: "admin", perangkatId: "seed", dibuatPada: sekarang }], "lokal");

/** Start a server on a random port and return its base URL. */
async function nyalakan(s: ReturnType<typeof buatServer>): Promise<string> {
  await new Promise<void>((ok) => s.server.listen(0, ok));
  after(() => s.berhenti());
  return `http://localhost:${(s.server.address() as AddressInfo).port}`;
}

const pusat = buatServer({ peran: "pusat", db: dbPusat, kunciNode: KUNCI });
const urlPusat = await nyalakan(pusat);
const dbNode = bukaDb(":memory:");
const node = buatServer({ peran: "node", db: dbNode, kunciNode: KUNCI, kecamatan: "A", hulu: urlPusat, intervalSinkronMs: 0 });
const urlNode = await nyalakan(node);

/** POST JSON and return status + body. */
async function kirim(url: string, body: unknown, token?: string) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
  return { status: res.status, body: (await res.json()) as any };
}

/** Event recorded on kader.a's device. */
const ev = (id: string, e: Partial<Peristiwa>): Peristiwa =>
  ({ id, kecamatan: "A", petugasId: "kader.a", perangkatId: "hp-1", dibuatPada: sekarang, ...e }) as Peristiwa;
const warga = ev("ev-warga", { jenis: "warga", data: { id: "w1", nomor: "A-0001", nama: "Maria K.", kampung: "Atas", kecamatan: "A", diubahPada: sekarang } });
const trx = ev("ev-trx", { jenis: "transaksi", data: { wargaId: "w1", baris: [barisTransaksi("beras", 2, tarif)], total: 49000, mandiri: true } });

test("node pulls users from central, so a kader can log in at the node", async () => {
  await node.sinkronSekarang();
  const salah = await kirim(`${urlNode}/api/login`, { id: "kader.a", pin: "000000" });
  assert.equal(salah.status, 401);
  const ok = await kirim(`${urlNode}/api/login`, { id: "Kader.A ", pin: "123456" });
  assert.equal(ok.status, 200);
  assert.equal((ok.body as Sesi).pengguna.kecamatan, "A");
});

test("upload: valid events stored once, forged ones refused, catalogue returned", async () => {
  const { body: sesi } = await kirim(`${urlNode}/api/login`, { id: "kader.a", pin: "123456" });
  const palsu = ev("ev-palsu", { ...trx, id: "ev-palsu", petugasId: "kader.b" } as Peristiwa);
  const luar = ev("ev-luar", { ...trx, id: "ev-luar", kecamatan: "B" } as Peristiwa);
  const rusak = { ...trx, id: "ev-rusak", data: { wargaId: "w1" } };

  const r1 = await kirim(`${urlNode}/api/sync`, { cursor: 0, peristiwa: [warga, trx, palsu, luar, rusak] }, sesi.token);
  assert.equal(r1.status, 200);
  const b1 = r1.body as BalasanSinkron;
  assert.deepEqual(b1.diterima, ["ev-warga", "ev-trx"]);
  assert.deepEqual(b1.ditolak.map((d) => d.id).sort(), ["ev-luar", "ev-palsu", "ev-rusak"]);
  assert.ok(b1.peristiwa.some((e) => e.jenis === "tarif"), "catalogue pulled from central reaches the device");

  // Same upload again (e.g. connection dropped before the reply): nothing duplicated.
  await kirim(`${urlNode}/api/sync`, { cursor: b1.cursor, peristiwa: [warga, trx] }, sesi.token);
  assert.equal(semuaPeristiwa(dbNode).filter((e) => e.id === "ev-trx").length, 1);
  assert.ok(semuaPeristiwa(dbNode).find((e) => e.id === "ev-trx")?.diterimaPada, "node stamps receipt time");
});

test("node forwards local events to central", async () => {
  await node.sinkronSekarang();
  const ids = semuaPeristiwa(dbPusat).map((e) => e.id);
  assert.ok(ids.includes("ev-warga") && ids.includes("ev-trx"));
});

test("a shop account does not receive resident or transaction data (N5)", async () => {
  const { body: sesi } = await kirim(`${urlNode}/api/login`, { id: "toko.a", pin: "654321" });
  const { body } = await kirim(`${urlNode}/api/sync`, { cursor: 0, peristiwa: [] }, sesi.token);
  assert.ok(!(body as BalasanSinkron).peristiwa.some((e) => e.jenis === "warga" || e.jenis === "transaksi"));
});

test("field staff may settle a resident's bill but not the cooperative's payment to an agent", async () => {
  const { body: sesi } = await kirim(`${urlNode}/api/login`, { id: "kader.a", pin: "123456" });
  const masuk = ev("ev-bayar-masuk", { jenis: "pelunasan", data: { refId: "ev-trx", alur: "masuk", jumlah: 49000 } });
  const keluar = ev("ev-bayar-keluar", { jenis: "pelunasan", data: { refId: "krm-1", alur: "keluar", jumlah: 50000 } });
  const { body } = await kirim(`${urlNode}/api/sync`, { cursor: 0, peristiwa: [masuk, keluar] }, sesi.token);
  assert.deepEqual((body as BalasanSinkron).diterima, ["ev-bayar-masuk"]);
  assert.deepEqual((body as BalasanSinkron).ditolak.map((d) => d.id), ["ev-bayar-keluar"]);
});

test("central rejects a node with the wrong key, and requests without a session", async () => {
  const r = await fetch(`${urlPusat}/api/node/sync`, {
    method: "POST", headers: { "content-type": "application/json", "x-kunci-node": "salah" },
    body: JSON.stringify({ kecamatan: "A", cursor: 0, peristiwa: [] }),
  });
  assert.equal(r.status, 403);
  assert.equal((await kirim(`${urlNode}/api/sync`, { cursor: 0, peristiwa: [] })).status, 401);
});
