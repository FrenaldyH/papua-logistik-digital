// Minimal hash router: "#/transaksi" -> "/transaksi". Works offline and needs no server routing.
import { useSyncExternalStore } from "react";

/** Subscribe to hash changes. */
const langgan = (f: () => void) => {
  window.addEventListener("hashchange", f);
  return () => window.removeEventListener("hashchange", f);
};

/** Current route path, "/" by default. */
export function useRute(): string {
  return useSyncExternalStore(langgan, () => location.hash.slice(1) || "/");
}

/** Navigate to a route. */
export function pindah(path: string): void {
  location.hash = path;
}
