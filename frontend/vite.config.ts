import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
  ],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: "preview-runtime", test: /preview-runtime\.generated\.js/ },
            { name: "editor-core", test: /node_modules[\\/]@codemirror[\\/](state|view|language|commands)[\\/]/ },
          ],
        },
      },
    },
  },
});
