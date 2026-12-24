import { defineConfig } from 'vite';

export default defineConfig({
  server: {
    port: 5173,
    open: false,
  },
  build: {
    target: 'es2022',
    outDir: 'dist',
    // Várias páginas: protótipo antigo, região nova e prévia do herói
    rollupOptions: {
      input: {
        main: 'index.html',
        fase: 'fase.html',
        heroPreview: 'hero-preview.html',
      },
    },
  },
});
