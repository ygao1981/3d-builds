import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { normalizeBasePath } from "./shared/base-path.mjs";
const base = normalizeBasePath(process.env.STUDIO_BASE_PATH);

export default defineConfig({
  plugins: [
    react(),
    // Keep the public brand image within this mount on nested deployments.
    // The two existing JSX callers use root-absolute public asset paths.
    {
      name: "studio-public-base",
      enforce: "pre",
      transform(code, id) {
        if (base === "/" || !id.endsWith(".jsx") || !code.includes('src="/lisen-logo.svg"')) return;
        return code.replaceAll('src="/lisen-logo.svg"', 'src="' + base + 'lisen-logo.svg"');
      },
    },
  ],
  base,
  server: {
    port: 5438,
    strictPort: true,
    proxy: { [base + "api/"]: `http://127.0.0.1:${process.env.STUDIO_PORT || 5439}` },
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
