import { defineConfig } from "vite";
import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import babel from "@rolldown/plugin-babel";
import tanstackRouter from "@tanstack/router-plugin/vite";

export default defineConfig({
  plugins: [
    tanstackRouter({
      target: "react",
      autoCodeSplitting: true,
    }),
    react(),
    babel({
      include: /\.[jt]sx?$/,
      presets: [reactCompilerPreset()],
    }),
  ],
  server: {
    proxy: {
      "/api": {
        target: "http://localhost:5277",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ""),
      },
      "/hubs": {
        target: "http://localhost:5277",
        changeOrigin: true,
        ws: true,
      },
      "/uploads": {
        target: "http://localhost:5277",
        changeOrigin: true,
      },
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("node_modules/@tanstack/")) return "tanstack";
          if (id.includes("node_modules/@microsoft/signalr/")) return "signalr";
          if (id.includes("node_modules/zod/")) return "zod";
          return undefined;
        },
      },
    },
  },
});
