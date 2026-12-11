// Login screen (GOV.UK form pattern): error summary on top, inline errors on fields.
import { useState, type FormEvent } from "react";
import { masuk } from "./lib/sesi.ts";
import { sinkron } from "./lib/sync.ts";
import { Isian, RingkasanGalat, Tombol } from "./ui.tsx";

type Galat = { id?: string; pesan: string };

/** Username + PIN form. The first login needs the district node; afterwards the session stays on the device. */
export default function Login() {
  const [id, setId] = useState("");
  const [pin, setPin] = useState("");
  const [galat, setGalat] = useState<Galat[]>([]);
  const [proses, setProses] = useState(false);

  /** Validate locally, then ask the node. */
  async function kirim(ev: FormEvent) {
    ev.preventDefault();
    const g: Galat[] = [];
    if (!id.trim()) g.push({ id: "id", pesan: "Isi nama pengguna" });
    if (!/^\d{6}$/.test(pin)) g.push({ id: "pin", pesan: "PIN harus 6 angka" });
    setGalat(g);
    if (g.length) return;
    setProses(true);
    try {
      await masuk(id.trim().toLowerCase(), pin);
      void sinkron(); // download this user's records right away
    } catch (err) {
      setGalat([{ pesan: (err as Error).message }]);
      setProses(false);
    }
  }

  const galatDari = (f: string) => galat.find((g) => g.id === f)?.pesan;
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center p-6">
      <img src="/icon.svg" alt="" className="mb-4 size-16" />
      <h1 className="text-3xl font-bold">PapuaLogistik Digital</h1>
      <p className="mb-6 text-lg text-redup">Masuk dengan akun dari koperasi.</p>
      <RingkasanGalat galat={galat} />
      <form onSubmit={kirim} noValidate>
        <Isian id="id" label="Nama pengguna" petunjuk="Contoh: kader.a" autoCapitalize="none" autoComplete="username"
          spellCheck={false} value={id} onChange={(e) => setId(e.target.value)} galat={galatDari("id")} />
        <Isian id="pin" label="PIN" petunjuk="6 angka" type="password" inputMode="numeric" autoComplete="current-password"
          maxLength={6} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} galat={galatDari("pin")} />
        <Tombol type="submit" disabled={proses} className="w-full">{proses ? "Memeriksa…" : "Masuk"}</Tombol>
      </form>
    </main>
  );
}
