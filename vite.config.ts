import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The console talks to the control plane and the telemetry gateway through a proxy
// in development, so the browser never needs a CORS exception and the token stays
// in one place.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      "/api": {
        target: process.env.SEAN_CONTROL_URL ?? "http://127.0.0.1:8080",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ""),
      },
      "/telemetry": {
        target: process.env.SEAN_TELEMETRY_URL ?? "http://127.0.0.1:8087",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/telemetry/, ""),
      },
      "/notebook": {
        target: process.env.SEAN_NOTEBOOK_URL ?? "http://127.0.0.1:8088",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/notebook/, ""),
      },
    },
  },
  build: {
    outDir: "dist",
    sourcemap: true,
    rollupOptions: {
      output: {
        manualChunks: {
          react: ["react", "react-dom"],
          motion: ["motion/react"],
          charts: ["recharts"],
          editor: ["codemirror", "@codemirror/state", "@codemirror/view", "@codemirror/lang-python", "@codemirror/theme-one-dark"],
        },
      },
    },
  },
  preview: { port: 4173 },
});
