/**
 * HTML de la sección "Sobre Munay" (página de inicio y vista previa del panel).
 * Con foto: foto a un lado y texto al otro (en celular, la foto arriba).
 */

import { esc } from '../utilidades/html.js';
import { textoEnriquecidoHtml } from '../utilidades/texto-enriquecido.js';

/**
 * @param {{ sobretitulo: string, titulo: string, texto: string, url?: string|null }} sobre
 */
export function sobreMunayHtml(sobre) {
  const foto = sobre.url
    ? `<div class="sobre__foto"><img src="${esc(sobre.url)}" alt="" loading="lazy" decoding="async" /></div>`
    : '';
  return `
    <section id="sobre-munay" class="sobre${foto ? ' sobre--con-foto' : ''}" aria-labelledby="titulo-sobre">
      <div class="sobre__contenido contenedor">
        ${foto}
        <div class="sobre__texto">
          ${sobre.sobretitulo ? `<p class="sobretitulo">${esc(sobre.sobretitulo)}</p>` : ''}
          <h2 id="titulo-sobre" class="seccion__titulo">${esc(sobre.titulo || 'Sobre Munay')}</h2>
          <div class="sobre__parrafos texto-enriquecido">${textoEnriquecidoHtml(sobre.texto)}</div>
        </div>
      </div>
    </section>`;
}
