import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    vue(),
    // App-shell cache (production builds only) so a reload works offline. Only build files are cached:
    // /api responses are never stored, and statements are read from a file input, never fetched.
    VitePWA({
      registerType: "autoUpdate",
      manifest: false,
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,csv}"],
        navigateFallbackDenylist: [/^\/api\//],
      },
    }),
  ],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  // guardedPost() uses relative /api URLs; in dev they go to the local FastAPI.
  server: { proxy: { "/api": "http://localhost:8000" } },
});
