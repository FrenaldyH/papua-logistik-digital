// The only way the app records something: wrap the data in an event envelope, store it as pending, try to sync.
import type { IsiPeristiwa, Jenis, Kecamatan, Peristiwa } from "../../../shared/types.ts";
import { TERTUNDA, db, idPerangkat } from "./db.ts";
import { bacaSesi } from "./sesi.ts";
import { sinkron } from "./sync.ts";

/** Record an event on this device. `kecamatan` defaults to the logged-in user's district. */
export async function catat<J extends Jenis>(jenis: J, data: IsiPeristiwa[J], kecamatan?: Kecamatan | null): Promise<Peristiwa> {
  const sesi = await bacaSesi();
  if (!sesi) throw new Error("Belum masuk");
  const e = {
    id: crypto.randomUUID(),
    jenis,
    data,
    kecamatan: kecamatan === undefined ? sesi.pengguna.kecamatan : kecamatan,
    petugasId: sesi.pengguna.id,
    perangkatId: await idPerangkat(),
    dibuatPada: new Date().toISOString(),
  } as Peristiwa;
  await db.peristiwa.put({ id: e.id, jenis, status: TERTUNDA, e });
  void sinkron(); // fire and forget: offline simply leaves it pending
  return e;
}
