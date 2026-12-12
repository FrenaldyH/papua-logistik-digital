// Minimal hash router: "#/transaksi" -> "/transaksi". Works offline and needs no server routing.
import { useEffect, useSyncExternalStore } from "react";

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

/** Start at the top whenever the shown page or step changes; otherwise the previous scroll position carries over. */
export function useMulaiDariAtas(tampilan: unknown): void {
  // Braces matter: newer Chrome returns a Promise from scrollTo, which React would call as a cleanup function.
  useEffect(() => { scrollTo(0, 0); }, [tampilan]);
}
