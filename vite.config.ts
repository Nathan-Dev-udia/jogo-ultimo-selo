import { defineConfig } from 'vite';

export default defineConfig({
  server: {
    port: 5173,
    open: false,
  },
  build: {
    target: 'es2022',
    outDir: 'dist',
    // Várias páginas: região nova na raiz (/ e /fase.html), protótipo antigo e prévia do herói
    rollupOptions: {
      input: {
        main: 'index.html',
        fase: 'fase.html',
        prototipo: 'prototipo.html',
        heroPreview: 'hero-preview.html',
      },
    },
  },
});
