// comment-mode.js: the script every Kpal page loads. One small file, no framework; built beside the app into dist/.
import { defineConfig } from "vite";

export default defineConfig({
  publicDir: false,
  build: { emptyOutDir: false, lib: { entry: "comment-mode/index.ts", formats: ["iife"], name: "KpalCommentMode", fileName: () => "comment-mode.js" } },
});
