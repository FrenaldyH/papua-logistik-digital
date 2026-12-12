// Reactive application state: every non-rejected event on the device, folded by the shared reducer.
import { useMemo } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { bangunKeadaan, type Keadaan } from "../../../shared/rumus.ts";
import { DITOLAK, TERTUNDA, bacaMeta, db } from "./db.ts";

/**
 * Current state, recomputed whenever IndexedDB changes (new record, sync download).
 * `siap` is false until the first read finishes: screens must not claim "nothing here" before that.
 * `lengkap` is true once the server's last page is in these rows; KPIs from a partial download are wrong.
 */
export function useKeadaan(): Keadaan & { siap: boolean; lengkap: boolean } {
  // One transaction: read separately, the flag could arrive before the rows it describes.
  const baca = useLiveQuery(() => db.transaction("r", db.peristiwa, db.meta, async () => ({
    rows: await db.peristiwa.where("status").notEqual(DITOLAK).toArray(),
    lengkap: (await bacaMeta<boolean>("unduhLagi")) === false,
  })), []);
  return useMemo(() => ({ ...bangunKeadaan((baca?.rows ?? []).map((r) => r.e)), siap: baca !== undefined, lengkap: baca?.lengkap ?? false }), [baca]);
}

/** Live count of own records the server refused. */
export function useJumlahDitolak(): number {
  return useLiveQuery(() => db.peristiwa.where("status").equals(DITOLAK).count(), [], 0);
}

/** Live count of events waiting for upload. */
export function useJumlahTertunda(): number {
  return useLiveQuery(() => db.peristiwa.where("status").equals(TERTUNDA).count(), [], 0);
}
