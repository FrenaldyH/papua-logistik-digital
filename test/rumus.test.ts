// Checks for the shared formulas: tariff breakdown, last-write-wins state, voiding, and MOV KPIs.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { IsiPeristiwa, Jenis, Kecamatan, Peristiwa } from "../shared/types.ts";
import { bangunKeadaan, hitungKpi, rincianTarif } from "../shared/rumus.ts";

/** Build a test event with sensible envelope defaults. */
function ev<J extends Jenis>(id: string, jenis: J, data: IsiPeristiwa[J], dibuatPada: string, kecamatan: Kecamatan | null = "A"): Peristiwa {
  return { id, jenis, data, kecamatan, petugasId: "u1", perangkatId: "d1", dibuatPada } as Peristiwa;
}

const tarif = { barangId: "beras", hargaDasar: 14000, ongkosAngkut: 6000, komisiAgen: 1000, marginKoperasi: 500, diubahPada: "2027-01-01" };
const baris = [{ barangId: "beras", jumlah: 2, tarif: rincianTarif(tarif), subtotal: 43000 }];
const warga = (id: string, kecamatan: Kecamatan, diubahPada = "2027-03-01T00:00:00Z", nama = id) =>
  ev(`w-${id}-${diubahPada}`, "warga", { id, nomor: id, nama, kampung: "K1", kecamatan, diubahPada }, diubahPada, kecamatan);

// Fixture: three residents, A-district transactions in June 2027, one shipment late by WIT calendar.
const log: Peristiwa[] = [
  warga("w1", "A"), warga("w2", "A"), warga("w3", "B"),
  ev("t1", "transaksi", { wargaId: "w1", baris, total: 43000, mandiri: true }, "2027-06-10T02:00:00Z"),
  ev("t2", "transaksi", { wargaId: "w2", baris, total: 43000, mandiri: false }, "2027-06-12T02:00:00Z"),
  ev("t3", "transaksi", { wargaId: "w3", baris, total: 43000, mandiri: true }, "2027-04-01T02:00:00Z", "B"), // outside window
  ev("l1", "pelunasan", { refId: "t1", alur: "masuk", jumlah: 43000 }, "2027-06-12T02:00:00Z"), // 2 days
  ev("p1", "pengiriman", { kode: "P1", tokoId: "s1", barang: [], jadwalTiba: "2027-06-07", komisi: 50000 }, "2027-06-05T02:00:00Z"),
  ev("p2", "pengiriman", { kode: "P2", tokoId: "s1", barang: [], jadwalTiba: "2027-06-20", komisi: 50000 }, "2027-06-15T02:00:00Z"),
  ev("l2", "pelunasan", { refId: "p1", alur: "keluar", jumlah: 50000 }, "2027-06-11T02:00:00Z"), // 6 days
  ev("r1", "penerimaan", { pengirimanId: "p1", mutu: "baik" }, "2027-06-07T20:00:00Z"), // = 8 June 05:00 WIT -> late
  ev("r2", "penerimaan", { pengirimanId: "p2", mutu: "baik" }, "2027-06-19T01:00:00Z"), // on time
  ev("h1", "hitungFisik", { barangId: "beras", lokasi: "Gudang A", catatanSistem: 95, fisik: 100 }, "2027-06-20T02:00:00Z"),
  ev("h2", "hitungFisik", { barangId: "beras", lokasi: "Gudang A", catatanSistem: 110, fisik: 100 }, "2027-06-21T02:00:00Z"),
  ev("b1", "biayaOperasional", { bulan: "2027-06", jumlah: 300000 }, "2027-06-25T02:00:00Z"),
];
const opsi = { sekarang: new Date("2027-06-30T12:00:00Z"), baselineBiayaPerTransaksi: 200000, jumlahAgen: 2 };
const byKode = <T extends { kode: string }>(xs: T[]): Record<string, T> => Object.fromEntries(xs.map((x) => [x.kode, x]));

test("tariff total is the sum of published components", () => {
  assert.equal(rincianTarif(tarif).perSatuan, 21500);
});

test("master data: newest diubahPada wins regardless of arrival order", () => {
  const lama = warga("w9", "A", "2027-03-01T00:00:00Z", "Nama Lama");
  const baru = warga("w9", "A", "2027-03-05T00:00:00Z", "Nama Baru");
  assert.equal(bangunKeadaan([baru, lama]).warga.get("w9")?.nama, "Nama Baru");
  assert.equal(bangunKeadaan([lama, baru]).warga.get("w9")?.nama, "Nama Baru");
});

test("MOV indicators over the 30-day window", () => {
  const k = byKode(hitungKpi(bangunKeadaan(log), opsi).mov);
  assert.equal(k.M1.nilai, 7.5); // mean of 5% and 10%
  assert.equal(k.M1.status, "membaik"); // below 14% baseline, above 5% target
  assert.equal(k.M2.nilai, 4); // (2 + 6) / 2 days
  assert.equal(k.M2a.nilai, 6);
  assert.equal(k.M2b.nilai, 2);
  assert.equal(k.M3.nilai, 50); // p1 late in WIT, p2 on time
  assert.equal(k.M4.nilai, 66.7); // w1, w2 of 3 registered; t3 is outside the window
  assert.equal(k.M5.nilai, 75); // 300000 / 2 transactions = 150000 vs 200000 baseline
  assert.equal(k.M5.status, "tercapai");
});

test("district filter and voided transactions", () => {
  const a = byKode(hitungKpi(bangunKeadaan(log), { ...opsi, kecamatan: "A" }).mov);
  assert.equal(a.M4.nilai, 100);
  const batal = [...log, ev("k1", "koreksi", { refId: "t2", alasan: "salah input" }, "2027-06-13T00:00:00Z")];
  const v = byKode(hitungKpi(bangunKeadaan(batal), { ...opsi, kecamatan: "A" }).mov);
  assert.equal(v.M4.nilai, 50); // t2 voided, so w2 no longer active
});

test("duplicate settlements and receipts from offline devices count once", () => {
  const ganda = [...log,
    ev("l1b", "pelunasan", { refId: "t1", alur: "masuk", jumlah: 43000 }, "2027-06-20T02:00:00Z"), // later duplicate
    ev("r2b", "penerimaan", { pengirimanId: "p2", mutu: "rusak" }, "2027-06-25T01:00:00Z"), // second confirmation
  ];
  const k = byKode(hitungKpi(bangunKeadaan(ganda), opsi).mov);
  assert.equal(k.M2b.nilai, 2); // still only the first settlement of t1
  assert.equal(k.M3.nilai, 50); // still two received shipments, p2 judged by its first receipt
});

test("supporting indicators", () => {
  const p = byKode(hitungKpi(bangunKeadaan(log), opsi).pendukung);
  assert.equal(p.P1.nilai, 50); // t1 mandiri, t2 assisted
  assert.equal(p.P2.nilai, 50); // one agent id (u1) of 2 recorded shipments
  assert.equal(p.P4.nilai, 100);
});
