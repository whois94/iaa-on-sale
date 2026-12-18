import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import { webAssets } from './tools/web-assets.mjs'

const packs = webAssets()
const sound = 'audio/intro.wav'

export default defineConfig({
  base: './',
  plugins: [{
    name: 'shop-assets',
    // Serve the same files in development and on Pages. Keep the source
    // meshes, thumbnails and unfiltered tracks out of the public release.
    configureServer(server) {
      for (const { fileName, data } of packs) {
        server.middlewares.use('/' + fileName, (_request, response) => {
          response.setHeader('Content-Type', 'application/octet-stream')
          response.end(data)
        })
      }
    },
    generateBundle() {
      for (const { fileName, data } of packs)
        this.emitFile({ type: 'asset', fileName, source: data })
      for (const fileName of ['store.svg', sound, 'THIRD_PARTY_NOTICES.txt'])
        this.emitFile({ type: 'asset', fileName, source: readFileSync('public/' + fileName) })
    },
    // Discover data directly from the HTML, in parallel with the JS modules.
    // Same CORS mode as fetch() so the browser can reuse the response.
    transformIndexHtml() {
      return [...packs, { name: 'sound', fileName: sound }].map(({ name, fileName }) => ({
        tag: 'link',
        attrs: { id: 'preload-' + name, rel: 'preload', as: 'fetch', crossorigin: 'anonymous', href: './' + fileName },
        injectTo: 'head' as const,
      }))
    },
  }],
  build: {
    copyPublicDir: false,
    rollupOptions: { output: { manualChunks: { graphics: ['three'] } } },
  },
})
