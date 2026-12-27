import path from "path"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

// Builds yaffleapp.com/claude (claude.html) into the dist the app's own build
// has just written. A build of its own, not a second input in vite.config.ts:
// sharing chunks with it would split the app's bundle and slow its launch, and
// the service worker would keep the page for offline use, where it can't work.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  publicDir: false,
  build: {
    emptyOutDir: false,
    rollupOptions: { input: path.resolve(__dirname, "claude.html") },
  },
  resolve: { alias: { "@": path.resolve(__dirname, "./src") } },
})
