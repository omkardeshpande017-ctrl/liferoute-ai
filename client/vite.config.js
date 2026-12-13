import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  plugins: [tailwindcss()],
  build: { rollupOptions: { output: { manualChunks: { charts:['recharts'], maps:['leaflet'], motion:['motion/react'] } } } },
  server: { proxy: {
    '/api': 'http://localhost:4000',
    '/socket.io': { target:'http://localhost:4000', ws:true },
  } },
});
