import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { copiarDatosPublicados } from './scripts/datos-publicados.mjs';

/**
 * Al compilar en modo demo (vistas previas de Cloudflare Pages), primero copia
 * lo publicado en la web real, para que la prueba arranque igual que
 * munaypiezas.com.ar (ver scripts/datos-publicados.mjs).
 */
function datosPublicadosEnDemo() {
  let activo = false;
  return {
    name: 'munay:datos-publicados',
    apply: 'build',
    configResolved(config) {
      activo = config.mode === 'demo';
    },
    async buildStart() {
      if (!activo) return;
      try {
        const { productos } = await copiarDatosPublicados(fileURLToPath(new URL('.', import.meta.url)));
        this.info(`Datos publicados copiados (${productos} productos).`);
      } catch (error) {
        this.warn(`No se pudieron copiar los datos publicados; se usan los de ejemplo. ${error.message}`);
      }
    },
  };
}

/**
 * Configuración de Vite.
 * El sitio tiene dos páginas independientes:
 *  - index.html → web pública (catálogo)
 *  - admin.html → panel de administración
 *
 * `base` es la carpeta donde se publica la web. En GitHub Pages es
 * '/<nombre-del-repositorio>/' (lo define el workflow con BASE_PATH);
 * con dominio propio o en desarrollo es '/'.
 */
export default defineConfig({
  base: process.env.BASE_PATH ?? '/',
  plugins: [datosPublicadosEnDemo()],
  // El codificador WebP (solo lo usa el panel, ver admin/utilidades/imagenes.js)
  // trae su propio archivo .wasm: Vite no lo tiene que preparar de antemano.
  optimizeDeps: { exclude: ['@jsquash/webp'] },
  server: {
    port: 5173,
    open: false,
  },
  build: {
    rollupOptions: {
      input: {
        principal: fileURLToPath(new URL('./index.html', import.meta.url)),
        admin: fileURLToPath(new URL('./admin.html', import.meta.url)),
      },
    },
  },
});
