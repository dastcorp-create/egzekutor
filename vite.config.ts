import { defineConfig } from 'vitest/config'

export default defineConfig({
  base: './',
  // Czcionki trafiają do środka pliku ze stylami, więc strona nie pobiera niczego z obcych serwerów.
  build: { target: 'es2022', assetsInlineLimit: 200_000 },
  test: { include: ['tests/**/*.test.ts'] },
})
