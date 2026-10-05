import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Apply COEP/COOP headers ONLY on studio routes (needed for ffmpeg.wasm SharedArrayBuffer).
// Other pages (upgrade, dashboard, landing) must NOT have these headers
// because they break third-party scripts like Razorpay and Firebase Auth.
function conditionalCoepPlugin() {
  return {
    name: 'conditional-coep',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = req.url || '';
        // Only apply isolation headers on studio page loads
        if (
          url === '/app/studio' || url === '/app/studio/' ||
          url === '/app' || url === '/app/' ||
          url === '/studio' || url === '/studio/' ||
          url.startsWith('/studio')
        ) {
          res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
          res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
        }
        next();
      });
    }
  };
}

export default defineConfig({
  plugins: [conditionalCoepPlugin(), react()],
  worker: {
    format: 'es',
  },
  optimizeDeps: {
    exclude: ['@ffmpeg/ffmpeg', '@ffmpeg/util']
  },
  build: {
    rollupOptions: {
      // Prevent Rollup from trying to bundle sw.js
      external: [],
    }
  }
})