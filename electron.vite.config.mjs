import { resolve } from 'node:path'
import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  main: {},
  preload: {
    build: {
      // Sandboxed preloads cannot be ES modules (nor load a second file), so emit one CommonJS bundle.
      rollupOptions: {
        output: { format: 'cjs', entryFileNames: '[name].cjs' },
      },
    },
  },
  renderer: {
    plugins: [react()],
    build: {
      // The Workshop's page, and the bare page of the secure entry window.
      rollupOptions: { input: { index: resolve('src/renderer/index.html'), secret: resolve('src/renderer/secret.html') } },
    },
  },
})
