import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'

// Versão do sistema (SemVer, ver docs/versoes.md) e commit do build (a Vercel informa o commit)
const versao: string = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version
const commit = (process.env.VERCEL_GIT_COMMIT_SHA || '').slice(0, 7)

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  define: {
    'import.meta.env.VITE_APP_VERSION': JSON.stringify(versao),
    'import.meta.env.VITE_APP_COMMIT': JSON.stringify(commit),
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (id.includes('jspdf') || id.includes('pdfjs-dist')) return 'pdf-vendor';
          if (id.includes('docx') || id.includes('jszip') || id.includes('read-excel-file')) return 'office-vendor';
          if (id.includes('recharts') || id.includes('leaflet')) return 'charts-map-vendor';
          return undefined;
        },
      },
    },
  },
})
