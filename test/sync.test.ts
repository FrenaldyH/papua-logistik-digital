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
import { bangunKeadaan, barisTransaksi } from "../shared/rumus.ts";

const KUNCI = "kunci-uji";
const sekarang = new Date().toISOString();
const tarif = { barangId: "beras", hargaDasar: 14000, ongkosAngkut: 9000, komisiAgen: 1000, marginKoperasi: 500, diubahPada: sekarang };

// Central: two users and the published tariff.
const dbPusat = bukaDb(":memory:");
simpanPengguna(dbPusat, { id: "kader.a", nama: "Kader A", peran: "kader", kecamatan: "A", pinHash: hashPin("123456"), aktif: true });
simpanPengguna(dbPusat, { id: "toko.a", nama: "Toko A", peran: "toko", kecamatan: "A", pinHash: hashPin("654321"), aktif: true });
simpanPengguna(dbPusat, { id: "admin", nama: "Admin", peran: "admin", kecamatan: null, pinHash: hashPin("111111"), aktif: true });
simpanPengguna(dbPusat, { id: "manajemen", nama: "Ketua", peran: "manajemen", kecamatan: null, pinHash: hashPin("222222"), aktif: true });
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

test("staff receive residents without name or phone (N5)", async () => {
  const { body: sesi } = await kirim(`${urlPusat}/api/login`, { id: "manajemen", pin: "222222" });
  const { body } = await kirim(`${urlPusat}/api/sync`, { cursor: 0, peristiwa: [] }, sesi.token);
  const w = (body as BalasanSinkron).peristiwa.find((e) => e.id === "ev-warga")!.data as { id: string; nama: string };
  assert.equal(w.id, "w1"); // KPIs join on this
  assert.equal(w.nama, "A-0001");
  assert.ok(!JSON.stringify(body).includes("Maria"));
});

test("user administration: admin only, PIN reset and district move reach the node", async () => {
  const masuk = async (url: string, id: string, pin: string) => (await kirim(`${url}/api/login`, { id, pin }));
  const { body: bukanAdmin } = await masuk(urlPusat, "manajemen", "222222");
  const { body: admin } = await masuk(urlPusat, "admin", "111111");
  const u = { id: "agen.a", nama: "Agen A", peran: "agen", kecamatan: "A", aktif: true };
  const atur = (b: object, token = admin.token) => kirim(`${urlPusat}/api/pengguna`, b, token);

  assert.equal((await atur({ ...u, baru: true, pin: "333333" }, bukanAdmin.token)).status, 403);
  assert.equal((await atur({ ...u, baru: true })).status, 400, "a new user needs a PIN");
  const dibuat = await atur({ ...u, baru: true, pin: "333333" });
  assert.equal(dibuat.status, 200);
  assert.ok(!JSON.stringify(dibuat.body).includes("pinHash"));
  assert.equal((await atur({ ...u, baru: true, pin: "333333" })).status, 400, "never overwrites an existing id");
  assert.equal((await atur({ id: "admin", nama: "Admin", peran: "admin", kecamatan: null, aktif: false, baru: false })).status, 400);

  await node.sinkronSekarang();
  const { body: sesiNode } = await masuk(urlNode, "agen.a", "333333");
  const sinkron = async () => (await kirim(`${urlNode}/api/sync`, { cursor: 0, peristiwa: [] }, sesiNode.token)).status;
  assert.equal(await sinkron(), 200);

  // PIN reset: the open session on the node ends with the next node sync.
  await atur({ ...u, baru: false, pin: "444444" });
  await node.sinkronSekarang();
  assert.equal(await sinkron(), 401);
  assert.equal((await masuk(urlNode, "agen.a", "444444")).status, 200);

  // Moved to district B: node A must stop accepting the account.
  await atur({ ...u, kecamatan: "B", baru: false });
  await node.sinkronSekarang();
  assert.equal((await masuk(urlNode, "agen.a", "444444")).status, 401);
  assert.equal((await masuk(urlNode, "kader.a", "123456")).status, 200, "other accounts unaffected");
});

test("a replaced server resends everything instead of trusting a cursor from the old one (R8)", async () => {
  const { body: sesi } = await kirim(`${urlNode}/api/login`, { id: "kader.a", pin: "123456" });
  const minta = async (b: object) => (await kirim(`${urlNode}/api/sync`, { peristiwa: [], ...b }, sesi.token)).body as BalasanSinkron;
  const lama = await minta({ cursor: 99_999, server: "node-lama" });
  assert.ok(lama.peristiwa.some((e) => e.id === "tarif-1"));
  assert.equal((await minta({ cursor: lama.cursor, server: lama.server })).peristiwa.length, 0, "own cursor still honoured");
  assert.equal((await minta({ cursor: lama.cursor })).peristiwa.length, 0, "older app versions send no server id and must not loop");

  // Central replaced by an empty one: the node pushes its local records again and its accounts keep working.
  const dbBaru = bukaDb(":memory:");
  const urlBaru = await nyalakan(buatServer({ peran: "pusat", db: dbBaru, kunciNode: KUNCI }));
  const nodePindah = buatServer({ peran: "node", db: dbNode, kunciNode: KUNCI, kecamatan: "A", hulu: urlBaru, intervalSinkronMs: 0 });
  await nodePindah.sinkronSekarang();
  const ids = semuaPeristiwa(dbBaru).map((e) => e.id);
  assert.ok(ids.includes("ev-warga") && ids.includes("ev-trx"));
  assert.equal((await kirim(`${urlNode}/api/login`, { id: "kader.a", pin: "123456" })).status, 200);
  nodePindah.berhenti();
});

test("voiding a record (N6): own and recent only, dependants first, staff by area", async () => {
  simpanPengguna(dbPusat, { id: "kader.a2", nama: "Kader A2", peran: "kader", kecamatan: "A", pinHash: hashPin("555555"), aktif: true });
  simpanPengguna(dbPusat, { id: "keuangan", nama: "Keuangan", peran: "keuangan", kecamatan: null, pinHash: hashPin("666666"), aktif: true });
  simpanPengguna(dbPusat, { id: "logistik", nama: "Logistik", peran: "logistik", kecamatan: null, pinHash: hashPin("777777"), aktif: true });
  await node.sinkronSekarang();
  /** Log in and return an uploader that gives back accepted ids and refusal reasons. */
  const sebagai = async (url: string, id: string, pin: string) => {
    const { body: sesi } = await kirim(`${url}/api/login`, { id, pin });
    return async (...peristiwa: Peristiwa[]) => {
      const { body } = await kirim(`${url}/api/sync`, { cursor: 0, peristiwa }, sesi.token);
      return { ok: body.diterima as string[], tolak: (body.ditolak as { alasan: string }[]).map((d) => d.alasan) };
    };
  };
  const koreksi = (id: string, refId: string, x: Partial<Peristiwa> = {}) => ev(id, { jenis: "koreksi", data: { refId, alasan: "Salah isi" }, ...x } as Partial<Peristiwa>);
  const kader = await sebagai(urlNode, "kader.a", "123456");
  const kader2 = await sebagai(urlNode, "kader.a2", "555555");

  // Correction listed before its record in one upload: still accepted.
  const salah = ev("ev-salah", { ...trx, id: "ev-salah" } as Peristiwa);
  assert.deepEqual((await kader(koreksi("k-1", "ev-salah"), salah)).ok, ["ev-salah", "k-1"]);

  // ev-trx was settled in an earlier test: refused until the settlement itself is voided.
  assert.match((await kader(koreksi("k-2", "ev-trx"))).tolak[0], /Sudah dibayar/);
  assert.match((await kader2(koreksi("k-3", "ev-bayar-masuk", { petugasId: "kader.a2" }))).tolak[0], /pencatatnya/);
  assert.deepEqual((await kader(koreksi("k-4", "ev-bayar-masuk"), koreksi("k-5", "ev-trx"))).ok, ["k-4", "k-5"]);

  // Re-upload after a lost reply stays accepted; unknown records, free-text reasons and master data do not.
  assert.deepEqual((await kader(koreksi("k-5", "ev-trx"))).ok, ["k-5"]);
  assert.match((await kader(koreksi("k-6", "tidak-ada"))).tolak[0], /tidak ditemukan/);
  assert.equal((await kader(ev("k-7", { jenis: "koreksi", data: { refId: "ev-trx", alasan: "Maria K. salah" } }))).tolak.length, 1);
  assert.match((await kader(koreksi("k-8", "ev-warga"))).tolak[0], /tidak bisa dibatalkan/);

  // Older than 24 hours: not by the kader, but by finance at central; logistics has no say over transactions.
  const lama = ev("ev-lama", { ...trx, id: "ev-lama", dibuatPada: new Date(Date.now() - 25 * 3_600_000).toISOString() } as Peristiwa);
  await kader(lama);
  assert.match((await kader(koreksi("k-9", "ev-lama"))).tolak[0], /24 jam/);
  await node.sinkronSekarang();
  const keuangan = await sebagai(urlPusat, "keuangan", "666666"), logistik = await sebagai(urlPusat, "logistik", "777777");
  assert.equal((await logistik(koreksi("k-10", "ev-lama", { petugasId: "logistik" }))).tolak.length, 1);
  assert.equal((await keuangan(koreksi("k-11", "ev-lama", { petugasId: "keuangan", kecamatan: null }))).tolak.length, 1, "must carry the record's district");
  assert.deepEqual((await keuangan(koreksi("k-12", "ev-lama", { petugasId: "keuangan" }))).ok, ["k-12"]);

  // The void travels back to the district node; the record itself is kept.
  await node.sinkronSekarang();
  const k = bangunKeadaan(semuaPeristiwa(dbNode));
  assert.equal(k.transaksi.length, 0);
  assert.deepEqual(k.batal.map((e) => e.id).sort(), ["ev-bayar-masuk", "ev-lama", "ev-salah", "ev-trx"]);
  assert.equal(k.dibatalkan.get("ev-lama")!.petugasId, "keuangan");
});

test("central rejects a node with the wrong key, and requests without a session", async () => {
  const r = await fetch(`${urlPusat}/api/node/sync`, {
    method: "POST", headers: { "content-type": "application/json", "x-kunci-node": "salah" },
    body: JSON.stringify({ kecamatan: "A", cursor: 0, peristiwa: [] }),
  });
  assert.equal(r.status, 403);
  assert.equal((await kirim(`${urlNode}/api/sync`, { cursor: 0, peristiwa: [] })).status, 401);
});
