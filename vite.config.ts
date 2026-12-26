import { defineConfig } from 'vitest/config';

// Relative base: the same build is opened from disk by Electron and served from a subfolder on the web.
export default defineConfig({
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
  test: { include: ['tests/**/*.test.ts'] },
});
