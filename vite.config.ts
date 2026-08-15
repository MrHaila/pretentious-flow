import { defineConfig } from "vite-plus";
import vue from "@vitejs/plugin-vue";
import { snapshotsPlugin } from "./vite-plugin-snapshots.js";

// https://vite.dev/config/
export default defineConfig({
  fmt: { ignorePatterns: [".scratch/**", ".agents/**"] },
  lint: { options: { typeAware: true, typeCheck: true } },
  plugins: [vue(), snapshotsPlugin()],
  test: {
    exclude: ["e2e/**", "node_modules/**"],
  },
});
