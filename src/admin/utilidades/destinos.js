/**
 * Lugares de la web a los que puede llevar un enlace del panel: el botón de
 * una diapositiva de la portada o un mosaico de las secciones inferiores.
 */

import { hijasDe } from './categorias.js';

/**
 * @param {Array} categorias
 * @param {string} textoSinEnlace  Texto de la opción vacía (ej: "Sin botón").
 * @returns {Array<{ enlace: string, texto: string }>}
 */
export function destinosDeEnlace(categorias, textoSinEnlace) {
  const destinos = [
    { enlace: '', texto: textoSinEnlace },
    { enlace: '#/productos', texto: 'Todos los productos' },
  ];
  for (const principal of hijasDe(categorias, null)) {
    destinos.push({ enlace: `#/productos/${principal.slug}`, texto: principal.nombre });
    for (const hija of hijasDe(categorias, principal.id)) {
      destinos.push({ enlace: `#/productos/${principal.slug}/${hija.slug}`, texto: `${principal.nombre} › ${hija.nombre}` });
    }
  }
  destinos.push({ enlace: '#/sobre-munay', texto: 'Sobre Munay' });
  return destinos;
}

/**
 * Opciones de un <select> de destinos. Si el enlace guardado ya no existe
 * (ej: categoría renombrada), se conserva como "Otro: …".
 */
export function opcionesDestinoHtml(destinos, actual, esc) {
  const conocido = destinos.some((x) => x.enlace === actual);
  return [...destinos, ...(conocido ? [] : [{ enlace: actual, texto: `Otro: ${actual}` }])]
    .map((x) => `<option value="${esc(x.enlace)}" ${x.enlace === actual ? 'selected' : ''}>${esc(x.texto)}</option>`)
    .join('');
}
