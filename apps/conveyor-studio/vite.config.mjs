import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig({
  plugins: [react()],
  base: process.env.STUDIO_BASE_PATH || "/",
  server: {
    port: 5438,
    strictPort: true,
    proxy: { "/api": "http://127.0.0.1:5439" },
  },
  preview: { port: 5438, strictPort: true },
  build: {
    chunkSizeWarningLimit: 1100,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("/node_modules/three/")) return "three";
          if (/\/node_modules\/(react|react-dom|scheduler)\//.test(id))
            return "react";
        },
      },
    },
  },
});
