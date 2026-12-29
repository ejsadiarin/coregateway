import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/postcss";
import fs from "node:fs";
import path from "node:path";

import { EXCALIDRAW_ASSETS_MOUNT } from "./src/lib/excalidraw-assets";
import { PDFJS_ASSETS_MOUNT } from "./src/lib/pdf-assets";

// Excalidraw loads its fonts/locales at runtime from `EXCALIDRAW_ASSET_PATH`,
// falling back to the esm.sh CDN when a path is missing. To keep the app
// offline-capable we serve those assets from our own origin: the dev server
// proxies them straight out of the package, and the build copies them into
// `dist/excalidraw-assets/`. The canvas sets the matching asset path.
const EXCALIDRAW_DIST = path.resolve(__dirname, "node_modules/@excalidraw/excalidraw/dist/prod");
const EXCALIDRAW_ASSET_SUBDIRS = ["fonts", "locales", "data"];

// pdf.js (the Feed's PDF viewer) likewise loads its character maps,
// standard fonts, colour profiles and image decoders at runtime; they are
// served the same way, from our origin.
const PDFJS_DIST = path.resolve(__dirname, "node_modules/pdfjs-dist");
const PDFJS_ASSET_SUBDIRS = ["cmaps", "standard_fonts", "iccs", "wasm"];

const CONTENT_TYPES: Record<string, string> = {
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".css": "text/css",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".wasm": "application/wasm",
};

// packageAssets serves a package's runtime asset folders (subdirs of dist)
// under mount: straight out of the package in dev, copied into the build.
function packageAssets(name: string, mount: string, dist: string, subdirs: string[]): Plugin {
  return {
    name,
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!req.url || !req.url.startsWith(mount)) return next();
        const rel = decodeURIComponent(req.url.slice(mount.length).split("?")[0]);
        const file = path.join(dist, rel);
        const inside = subdirs.some((sub) => file.startsWith(path.join(dist, sub) + path.sep));
        if (!inside || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
          return next();
        }
        res.setHeader("Content-Type", CONTENT_TYPES[path.extname(file)] ?? "application/octet-stream");
        fs.createReadStream(file).pipe(res);
      });
    },
    async writeBundle(options) {
      const outDir = path.resolve(options.dir ?? "dist", mount.slice(1));
      for (const sub of subdirs) {
        await fs.promises.cp(path.join(dist, sub), path.join(outDir, sub), {
          recursive: true,
        });
      }
    },
  };
}

const VENDOR =
  /\/node_modules\/(react|react-dom|scheduler|react-router|react-router-dom|motion|motion-dom|motion-utils|framer-motion|@tanstack\/[^/]+|tailwind-merge)\//;

export default defineConfig({
  plugins: [
    react(),
    packageAssets("excalidraw-assets", EXCALIDRAW_ASSETS_MOUNT, EXCALIDRAW_DIST, EXCALIDRAW_ASSET_SUBDIRS),
    packageAssets("pdfjs-assets", PDFJS_ASSETS_MOUNT, PDFJS_DIST, PDFJS_ASSET_SUBDIRS),
  ],
  css: {
    postcss: {
      plugins: [tailwindcss()],
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
    // cmdk (and any dep bundling its own copy) must share the app's React
    // instance, or hooks crash with "invalid hook call" in dev.
    dedupe: ["react", "react-dom"],
  },
  build: {
    rollupOptions: {
      output: {
        // The libraries every page needs, apart from the app's own code: a
        // deploy changes the app, and this file stays on the device.
        manualChunks: (id) => (VENDOR.test(id) ? "vendor" : undefined),
      },
    },
  },
  // pdf.js's worker (the Feed's PDF viewer) is an ES module.
  worker: {
    format: "es",
  },
  // Draw's bottom sheet is lazy-loaded with the editor chunk. Pre-bundle vaul
  // so the first board open in dev does not trigger an optimise-and-reload in
  // the middle of the lazy import.
  optimizeDeps: {
    include: ["vaul"],
  },
  server: {
    port: 3000,
    // A browser test's report landing there would reload the page under test.
    watch: { ignored: ["**/playwright-report/**", "**/test-results/**"] },
  },
});
