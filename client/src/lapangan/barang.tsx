// Pictograms for goods (N3: picture-first interface). Each item always shows its name next to the icon.
// ponytail: generic lucide icons; replace with photos/illustrations tested with residents, since icons that
// are not culturally adapted are a known usability problem for low-literacy users.
import { Cuboid, Droplets, Egg, Fish, Package, SoapDispenserDroplet, Soup, Wheat } from "lucide-react";
import type { LucideIcon } from "lucide-react";

const IKON: Record<string, LucideIcon> = {
  beras: Wheat, minyak: Droplets, gula: Cuboid, garam: Package, mi: Soup, sabun: SoapDispenserDroplet, ikan: Fish, telur: Egg,
};

/** Round pictogram for a product's icon key. */
export function IkonBarang({ ikon, ukuran = 28 }: { ikon: string; ukuran?: number }) {
  const Ikon = IKON[ikon] ?? Package;
  return (
    <span className="grid shrink-0 place-items-center rounded-full bg-waspada-latar text-aksen" style={{ width: ukuran * 1.8, height: ukuran * 1.8 }}>
      <Ikon aria-hidden size={ukuran} />
    </span>
  );
}
