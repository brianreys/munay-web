/**
 * HTML de la sección "Sobre Munay" (página de inicio y vista previa del panel).
 *
 * - Foto a la izquierda o a la derecha del texto (en celular, la foto arriba).
 * - Foto de fondo con el texto encima: en celular usa su propia foto (o
 *   recorte) si tiene; si no, la de computadora recortada al centro.
 */

import { FORMATO_SOBRE_FONDO } from '../servicios/sobre-munay.js';
import { esc } from '../utilidades/html.js';
import { textoEnriquecidoHtml } from '../utilidades/texto-enriquecido.js';

/**
 * @param {{ sobretitulo: string, titulo: string, texto: string, url?: string|null,
 *   urlMovil?: string|null, posicion?: string, alineacionTitulo?: string }} sobre
 * @param {{ vista?: 'escritorio'|'movil' }} [opciones]
 *   `vista`: fuerza la foto de un formato (para las vistas previas del panel,
 *   donde el ancho de la pantalla no dice qué foto mostrar).
 */
export function sobreMunayHtml(sobre, { vista } = {}) {
  const posicion = sobre.posicion ?? 'izquierda';
  const texto = `
    <div class="sobre__texto">
      ${sobre.sobretitulo ? `<p class="sobretitulo">${esc(sobre.sobretitulo)}</p>` : ''}
      <h2 id="titulo-sobre" class="seccion__titulo">${esc(sobre.titulo || 'Sobre Munay')}</h2>
      <div class="sobre__parrafos texto-enriquecido">${textoEnriquecidoHtml(sobre.texto)}</div>
    </div>`;

  if (sobre.url && posicion === 'fondo') {
    const urlMovil = sobre.urlMovil || null;
    const imagen = vista === 'movil' && urlMovil
      ? `<img src="${esc(urlMovil)}" alt="" loading="lazy" decoding="async" />`
      : `<picture>
           ${urlMovil && !vista
             ? `<source media="(max-width: ${FORMATO_SOBRE_FONDO.anchoMaximoMovil}px)" srcset="${esc(urlMovil)}" />`
             : ''}
           <img src="${esc(sobre.url)}" alt="" loading="lazy" decoding="async" />
         </picture>`;
    return `
      <section id="sobre-munay" class="sobre sobre--fondo${vista ? ` sobre--${vista}` : ''}" aria-labelledby="titulo-sobre">
        <div class="sobre__fondo" aria-hidden="true">${imagen}</div>
        <div class="sobre__contenido contenedor">${texto}</div>
      </section>`;
  }

  const foto = sobre.url
    ? `<div class="sobre__foto"><img src="${esc(sobre.url)}" alt="" loading="lazy" decoding="async" /></div>`
    : '';
  const clases = foto
    ? ` sobre--con-foto${posicion === 'derecha' ? ' sobre--foto-derecha' : ''}${sobre.alineacionTitulo === 'centro' ? ' sobre--titulo-centrado' : ''}`
    : '';
  return `
    <section id="sobre-munay" class="sobre${clases}" aria-labelledby="titulo-sobre">
      <div class="sobre__contenido contenedor">
        ${foto}
        ${texto}
      </div>
    </section>`;
}
