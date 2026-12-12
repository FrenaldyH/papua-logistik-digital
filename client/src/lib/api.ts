// Online-only calls for staff screens (server status, user administration). Everything else goes through sync.
import { bacaSesi, sesiBerakhir } from "./sesi.ts";

/** GET, or POST when `body` is given. Throws an Indonesian message on failure. */
export async function api<T>(path: string, body?: unknown): Promise<T> {
  const sesi = await bacaSesi();
  let res: Response;
  try {
    res = await fetch(path, {
      method: body === undefined ? "GET" : "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${sesi?.token ?? ""}` },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new Error("Server tidak terjangkau. Halaman ini butuh koneksi.");
  }
  const hasil = await res.json().catch(() => ({}));
  if (res.status === 401) await sesiBerakhir();
  if (!res.ok) throw new Error(hasil.galat ?? `Gagal (HTTP ${res.status})`);
  return hasil as T;
}
