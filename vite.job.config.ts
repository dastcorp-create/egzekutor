import { defineConfig } from 'vite'

// Składa skrypt porannego powiadomienia w jeden plik dla Node.
export default defineConfig({
  publicDir: false,
  build: { ssr: 'src/job/main.ts', outDir: 'dist-job', target: 'node22' },
})
