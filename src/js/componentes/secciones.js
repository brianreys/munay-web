/**
 * Secciones inferiores de la página de inicio: mosaicos con foto y texto
 * (ej: "Ver collares") que llevan a una categoría.
 */

import { normalizarEstiloSecciones } from '../servicios/secciones.js';
import { esc } from '../utilidades/html.js';

/** Un mosaico. Exportado para la vista previa del panel. */
export function seccionTileHtml({ url, titulo, enlace }, estilo) {
  const { vertical, horizontal, tamano, color } = normalizarEstiloSecciones(estilo);
  const contenido = `
    <img class="seccion-tile__imagen" src="${esc(url)}" alt="" loading="lazy" decoding="async" />
    ${titulo ? `<span class="seccion-tile__texto" data-vertical="${vertical}" data-horizontal="${horizontal}" data-tamano="${tamano}" style="color: ${color}">${esc(titulo)}</span>` : ''}`;
  return enlace
    ? `<a class="seccion-tile" href="${esc(enlace)}">${contenido}</a>`
    : `<div class="seccion-tile">${contenido}</div>`;
}

/** Bloque completo; vacío si no hay secciones activas. */
export function seccionesHtml(secciones, estilo) {
  if (!secciones.length) return '';
  return `
    <section class="secciones-inferiores contenedor" aria-label="Secciones">
      ${secciones.map((s) => seccionTileHtml(s, estilo)).join('')}
    </section>`;
}
