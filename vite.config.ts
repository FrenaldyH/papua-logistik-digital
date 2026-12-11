// Build config: React + Tailwind 4 + PWA (offline app shell, ADR-2). Dev server proxies /api to the
// Kecamatan A node, the same way a field device talks to its local node (ADR-1).
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  root: "client",
  build: { outDir: "../dist", emptyOutDir: true },
  server: { proxy: { "/api": "http://localhost:4001" } },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["icon.svg"],
      manifest: {
        name: "PapuaLogistik Digital",
        short_name: "PapuaLogistik",
        description: "Pencatatan distribusi kebutuhan pokok yang tetap jalan tanpa sinyal.",
        lang: "id",
        start_url: "/",
        display: "standalone",
        theme_color: "#1F5E3B",
        background_color: "#FAF8F5",
        icons: [
          { src: "icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        // Serve the app shell for every navigation while offline, but never cache API calls.
        navigateFallback: "index.html",
        navigateFallbackDenylist: [/^\/api\//],
      },
    }),
  ],
});
