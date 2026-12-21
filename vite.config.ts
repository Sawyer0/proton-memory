import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  build: {
    // Three.js WebGL + post-processing vendor chunk is ~600 kB minified (~155 kB gzip)
    // and is lazy-loaded only when entering the `ready` 3D viewer state.
    chunkSizeWarningLimit: 700,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'three-vendor',
              test: /node_modules[\\/]three[\\/]/,
            },
          ],
        },
      },
    },
  },
});
