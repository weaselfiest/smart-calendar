import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Прокси: фронт в dev-режиме ходит на бэкенд без CORS-настроек
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      "/api": "http://localhost:8000",
      "/ws": { target: "ws://localhost:8000", ws: true },
    },
  },
});
