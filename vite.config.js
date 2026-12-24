import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { randomUUID } from "node:crypto";
import { RELEASE_VERSION } from "./src/features/app-update/releaseVersion.js";

// The compiled client and version.json must come from the SAME build.
// Generate automatically on every build, including same-commit redeploys.
export default defineConfig(({ command }) => {
  const buildId = command === "build" ? randomUUID() : "development";
  return {
    define: { __PIXELALBUM_BUILD_ID__: JSON.stringify(buildId) },
    plugins: [
      react(),
      tailwindcss(),
      {
        name: "pixelalbum-version-manifest",
        apply: "build",
        generateBundle() {
          this.emitFile({
            type: "asset",
            fileName: "version.json",
            source: JSON.stringify({ schema: 1, buildId, releaseVersion: RELEASE_VERSION }) + "\n",
          });
        },
      },
    ],
  };
});
