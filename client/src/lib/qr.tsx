// QR codes (ADR-5: individual traceability). Drawing is fully offline; scanning uses the browser's native
// BarcodeDetector (Chrome on Android) and always offers typing the code by hand as a fallback.
import { useEffect, useRef, useState, type FormEvent } from "react";
import QRCode from "qrcode";
import { Camera, Keyboard } from "lucide-react";
import { Isian, Tombol } from "../ui.tsx";

/** Render `teks` as a QR image. */
export function KodeQR({ teks, ukuran = 220, label }: { teks: string; ukuran?: number; label: string }) {
  const [src, setSrc] = useState<string>();
  useEffect(() => {
    QRCode.toDataURL(teks, { margin: 1, width: ukuran * 2, errorCorrectionLevel: "M" }).then(setSrc);
  }, [teks, ukuran]);
  return src ? <img src={src} width={ukuran} height={ukuran} alt={label} className="rounded-lg bg-white p-2" /> : null;
}

// Minimal typing for the native BarcodeDetector API (not yet in TypeScript's DOM lib).
interface BarcodeDetectorLike { detect(src: CanvasImageSource): Promise<{ rawValue: string }[]> }
declare const BarcodeDetector: { new (o: { formats: string[] }): BarcodeDetectorLike } | undefined;

/** Camera scanner with manual entry. Calls `onHasil` once with the decoded or typed text. */
export function PindaiQR({ onHasil, labelManual }: { onHasil: (teks: string) => void; labelManual: string }) {
  const video = useRef<HTMLVideoElement>(null);
  const [mode, setMode] = useState<"kamera" | "manual">(typeof BarcodeDetector === "undefined" ? "manual" : "kamera");
  const [manual, setManual] = useState("");
  const [galat, setGalat] = useState<string>();

  useEffect(() => {
    if (mode !== "kamera" || typeof BarcodeDetector === "undefined") return;
    let aktif = true;
    let stream: MediaStream | undefined;
    const detektor = new BarcodeDetector({ formats: ["qr_code"] });
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
        if (!aktif || !video.current) return;
        video.current.srcObject = stream;
        await video.current.play();
        // Poll a few times per second; cheap enough for low-end phones.
        while (aktif) {
          const kode = await detektor.detect(video.current).catch(() => []);
          if (kode[0]?.rawValue) { aktif = false; onHasil(kode[0].rawValue); break; }
          await new Promise((r) => setTimeout(r, 300));
        }
      } catch {
        setMode("manual"); // no camera or permission denied
      }
    })();
    return () => { aktif = false; stream?.getTracks().forEach((t) => t.stop()); };
  }, [mode, onHasil]);

  /** Submit a hand-typed code. */
  function kirim(ev: FormEvent) {
    ev.preventDefault();
    if (!manual.trim()) return setGalat("Ketik kode yang tertulis di bawah QR");
    onHasil(manual.trim().toUpperCase());
  }

  return mode === "kamera" ? (
    <div>
      <video ref={video} muted playsInline className="aspect-square w-full rounded-xl bg-teks object-cover" />
      <p className="mt-2 text-redup">Arahkan kamera ke kode QR.</p>
      <Tombol varian="kedua" className="mt-3 w-full" onClick={() => setMode("manual")}>
        <Keyboard aria-hidden /> Ketik kode
      </Tombol>
    </div>
  ) : (
    <form onSubmit={kirim} noValidate>
      <Isian id="kode-manual" label={labelManual} petunjuk="Tulisan di bawah kode QR" autoCapitalize="characters"
        value={manual} onChange={(e) => setManual(e.target.value)} galat={galat} />
      <div className="flex gap-2">
        <Tombol type="submit" className="flex-1">Cari</Tombol>
        {typeof BarcodeDetector !== "undefined" && (
          <Tombol type="button" varian="kedua" onClick={() => setMode("kamera")} aria-label="Pakai kamera"><Camera aria-hidden /></Tombol>
        )}
      </div>
    </form>
  );
}
