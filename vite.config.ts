import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  base: "./",
  plugins: [react()],
  server: { port: 5173, strictPort: true },
  build: { outDir: "dist" },
  test: { exclude: ["dist/**", "dist-electron/**", "node_modules/**"] },
});
