/**
 * Secciones inferiores de la página de inicio: mosaicos con foto y texto
 * (ej: "Ver collares") que llevan a una categoría.
 */

import { esc } from '../utilidades/html.js';

/** Un mosaico. Exportado para la vista previa del panel. */
export function seccionTileHtml({ url, titulo, enlace }) {
  const contenido = `
    <img class="seccion-tile__imagen" src="${esc(url)}" alt="" loading="lazy" decoding="async" />
    ${titulo ? `<span class="seccion-tile__texto">${esc(titulo)}</span>` : ''}`;
  return enlace
    ? `<a class="seccion-tile" href="${esc(enlace)}">${contenido}</a>`
    : `<div class="seccion-tile">${contenido}</div>`;
}

/** Bloque completo; vacío si no hay secciones activas. */
export function seccionesHtml(secciones) {
  if (!secciones.length) return '';
  return `
    <section class="secciones-inferiores contenedor" aria-label="Secciones">
      ${secciones.map(seccionTileHtml).join('')}
    </section>`;
}
