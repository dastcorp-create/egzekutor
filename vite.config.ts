import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { loadEnv, type Plugin } from 'vite'
import { defineConfig } from 'vitest/config'

/** Wersja z bazą: ogranicza, z czym strona może się łączyć, i dodaje działanie bez internetu. */
function installable(base: string): Plugin {
  let out = ''
  return {
    name: 'egzekutor-pwa',
    apply: 'build',
    configResolved(c) { out = c.build.outDir },
    transformIndexHtml: {
      order: 'post',
      handler: () => [
        { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: `default-src 'self'; connect-src 'self' ${new URL(base).origin}; font-src 'self' data:; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'none'` }, injectTo: 'head-prepend' },
        { tag: 'link', attrs: { rel: 'manifest', href: './manifest.webmanifest' }, injectTo: 'head' },
      ],
    },
    writeBundle() {
      const files = readdirSync(out, { recursive: true, withFileTypes: true }).filter((f) => f.isFile() && f.name !== 'sw.js')
        .map((f) => join(f.parentPath, f.name)).sort()
      const hash = createHash('sha256')
      for (const f of files) hash.update(f).update(readFileSync(f))
      const list = files.map((f) => f.slice(join(out, '/').length)).map((f) => (f === 'index.html' ? './' : f))
      writeFileSync(join(out, 'sw.js'), readFileSync('src/sw.template.js', 'utf8')
        .replace('__CACHE__', `egzekutor-${hash.digest('hex').slice(0, 12)}`).replace('__FILES__', JSON.stringify(list)))
    },
  }
}

export default defineConfig(({ mode }) => {
  const url = loadEnv(mode, process.cwd()).VITE_SUPABASE_URL
  return {
    base: './',
    // Wersja pokazowa ma czcionki w środku pliku ze stylami, wersja z bazą jako osobne pliki.
    build: { target: 'es2022', ...(url ? {} : { assetsInlineLimit: 200_000 }) },
    plugins: url ? [installable(url)] : [],
    test: { include: ['tests/**/*.test.ts'] },
  }
})
