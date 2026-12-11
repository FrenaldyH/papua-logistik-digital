// Temporary shell for batch 1: proves the build, theme tokens and shared formulas work in the browser.
// Replaced by the router, login and home screen in batch 3.
import { rincianTarif, rupiah } from "../../shared/rumus.ts";

const contoh = rincianTarif({
  barangId: "beras", hargaDasar: 14000, ongkosAngkut: 6000, komisiAgen: 1000, marginKoperasi: 500, diubahPada: "",
});

/** Placeholder home page. */
export default function App() {
  return (
    <main className="mx-auto max-w-xl p-6">
      <h1 className="text-3xl font-bold text-utama">PapuaLogistik Digital</h1>
      <p className="mt-2 text-redup">Fondasi aplikasi siap. Contoh rincian tarif beras per kg:</p>
      <p className="mt-4 rounded-lg border border-garis bg-kartu p-4 text-xl font-semibold">{rupiah(contoh.perSatuan)}</p>
    </main>
  );
}
