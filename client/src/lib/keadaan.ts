// Reactive application state: every non-rejected event on the device, folded by the shared reducer.
import { useMemo } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { bangunKeadaan, type Keadaan } from "../../../shared/rumus.ts";
import { DITOLAK, TERTUNDA, db } from "./db.ts";

const KOSONG: never[] = [];

/** Current state, recomputed whenever IndexedDB changes (new record, sync download). */
export function useKeadaan(): Keadaan {
  const rows = useLiveQuery(() => db.peristiwa.where("status").notEqual(DITOLAK).toArray(), [], KOSONG);
  return useMemo(() => bangunKeadaan(rows.map((r) => r.e)), [rows]);
}

/** Live count of events waiting for upload. */
export function useJumlahTertunda(): number {
  return useLiveQuery(() => db.peristiwa.where("status").equals(TERTUNDA).count(), [], 0);
}
