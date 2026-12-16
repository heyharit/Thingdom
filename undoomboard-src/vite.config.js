import fs from "node:fs";
import path from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

const EXCALIDRAW_PROD_DIR = path.resolve(
  __dirname,
  "node_modules/@excalidraw/excalidraw/dist/prod"
);

const MIME_TYPES = {
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".wasm": "application/wasm",
};

function copyDirRecursive(srcDir, destDir) {
  if (!fs.existsSync(srcDir)) return;
  fs.mkdirSync(destDir, { recursive: true });
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

const rawBase = process.env.VITE_BASE_PATH || "/";
const BASE_PATH = rawBase.endsWith("/") ? rawBase : `${rawBase}/`;

function boardAssetsPlugin(basePath = "/") {
  const mountPath = `${basePath}board-assets`;
  return {
    name: "undoomboard-board-assets",
    configureServer(server) {
      server.middlewares.use(mountPath, (req, res, next) => {
        const cleanUrl = (req.url || "/").split("?")[0].replace(/^\/+/, "");
        const target = path.resolve(EXCALIDRAW_PROD_DIR, cleanUrl);
        if (!target.startsWith(EXCALIDRAW_PROD_DIR) || !fs.existsSync(target) || fs.statSync(target).isDirectory()) {
          return next();
        }
        const ext = path.extname(target).toLowerCase();
        res.setHeader("Content-Type", MIME_TYPES[ext] || "application/octet-stream");
        res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
        fs.createReadStream(target).pipe(res);
      });
    },
    writeBundle(options) {
      const outDir = options.dir || path.resolve(__dirname, "dist");
      const assetDest = path.join(outDir, "board-assets");
      copyDirRecursive(path.join(EXCALIDRAW_PROD_DIR, "fonts"), path.join(assetDest, "fonts"));
      copyDirRecursive(path.join(EXCALIDRAW_PROD_DIR, "locales"), path.join(assetDest, "locales"));
      for (const fileName of fs.readdirSync(EXCALIDRAW_PROD_DIR)) {
        if (fileName.startsWith("subset-") && fileName.endsWith(".js")) {
          fs.mkdirSync(assetDest, { recursive: true });
          fs.copyFileSync(path.join(EXCALIDRAW_PROD_DIR, fileName), path.join(assetDest, fileName));
        }
      }
    },
  };
}

export default defineConfig({
  base: BASE_PATH,
  plugins: [
    react(),
    boardAssetsPlugin(BASE_PATH),
    VitePWA({
      registerType: "autoUpdate",
      base: BASE_PATH,
      scope: BASE_PATH,
      includeAssets: [
        "favicon.png",
        "brand-icon.jpg",
        "apple-touch-icon.png",
        "icon-192.png",
        "icon-512.png",
      ],
      manifest: {
        name: "UnDoomBoard",
        short_name: "UnDoomBoard",
        description: "UnDoomBoard — Infinite hand-drawn whiteboard & visual thinking canvas by UnDooming",
        theme_color: "#111217",
        background_color: "#121212",
        display: "standalone",
        orientation: "any",
        start_url: BASE_PATH,
        scope: BASE_PATH,
        icons: [
          {
            src: `${BASE_PATH}icon-192.png`,
            sizes: "192x192",
            type: "image/png",
            purpose: "any",
          },
          {
            src: `${BASE_PATH}icon-512.png`,
            sizes: "512x512",
            type: "image/png",
            purpose: "any maskable",
          },
        ],
      },
      workbox: {
        maximumFileSizeToCacheInBytes: 10 * 1024 * 1024,
        globPatterns: ["**/*.{js,css,html,svg,png,jpg,woff2}"],
        globIgnores: ["**/fonts/Xiaolai/**", "**/board-assets/locales/**"],
        runtimeCaching: [
          {
            urlPattern: /\/board-assets\/.*/i,
            handler: "CacheFirst",
            options: {
              cacheName: "undoomboard-assets-cache",
              expiration: {
                maxEntries: 300,
                maxAgeSeconds: 60 * 60 * 24 * 365,
              },
            },
          },
        ],
      },
    }),
  ],
  build: {
    chunkSizeWarningLimit: 3000,
    rollupOptions: {
      output: {
        manualChunks: {
          "vendor-excalidraw": ["@excalidraw/excalidraw"],
          "vendor-mermaid": ["@excalidraw/mermaid-to-excalidraw"],
          "vendor-firebase": ["firebase/app", "firebase/auth", "firebase/firestore"],
        },
      },
    },
  },
});
