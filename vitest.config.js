import { defineConfig } from 'vitest/config';

/**
 * Pruebas automáticas (`npm test`). Corren en un navegador simulado (jsdom)
 * y SIEMPRE en modo demo: las variables de Supabase se vacían, así ninguna
 * prueba toca la base de datos real.
 */
export default defineConfig({
  test: {
    environment: 'jsdom',
    include: ['pruebas/**/*.test.js'],
    env: {
      VITE_SUPABASE_URL: '',
      VITE_SUPABASE_ANON_KEY: '',
    },
  },
});
