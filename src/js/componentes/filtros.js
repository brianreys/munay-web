/**
 * Filtros por categoría. Son enlaces comunes: cambian la URL y el router se
 * encarga de mostrar el resultado, así cada filtro se puede compartir.
 *
 * Dos niveles que se distinguen a simple vista:
 *  - Categorías: pestañas de texto, la elegida subrayada.
 *  - Subcategorías: chips chicos debajo, solo los de la categoría elegida.
 * En el celular cada nivel es una sola línea que se desliza con el dedo
 * (ver `.filtros` en componentes.css y `centrarFiltroActivo`).
 */

import { categoriasPrincipales, subcategorias } from '../servicios/catalogo.js';
import { rutaCategoria } from '../utilidades/enlaces.js';
import { esc } from '../utilidades/html.js';

/**
 * @param {Object} catalogo
 * @param {Object|null} categoriaActiva
 * @returns {string} HTML con las pestañas y, si hay, los chips de subcategorías
 */
export function filtrosHtml(catalogo, categoriaActiva = null) {
  // Si la categoría activa es una subcategoría, la "principal" es su padre.
  const principal = categoriaActiva?.padreId
    ? catalogo.categoriasPorId.get(categoriaActiva.padreId)
    : categoriaActiva;
  const hijos = principal ? subcategorias(catalogo, principal.id) : [];

  const pestanas = [
    pestana('Todos', rutaCategoria(), !principal),
    ...categoriasPrincipales(catalogo).map((cat) =>
      pestana(cat.nombre, rutaCategoria(cat), cat.id === principal?.id),
    ),
  ];

  const chips = hijos.length
    ? [
        chip('Todas', rutaCategoria(principal), categoriaActiva?.id === principal.id),
        ...hijos.map((hijo) => chip(hijo.nombre, rutaCategoria(hijo), hijo.id === categoriaActiva?.id)),
      ]
    : [];

  return `
    <nav class="filtros" aria-label="Filtrar por categoría">
      <ul class="filtros__pestanas">${pestanas.join('')}</ul>
      ${chips.length
        ? `<ul class="filtros__subcategorias" aria-label="Subcategorías de ${esc(principal.nombre)}">${chips.join('')}</ul>`
        : ''}
    </nav>`;
}

/**
 * En el celular, desliza cada fila para que la pestaña y el chip elegidos
 * queden a la vista (si no, una categoría del final quedaría tapada).
 * @param {HTMLElement} contenedor
 */
export function centrarFiltroActivo(contenedor) {
  for (const activo of contenedor.querySelectorAll('.filtros [aria-current="page"]')) {
    const fila = activo.closest('ul');
    if (fila.scrollWidth <= fila.clientWidth) continue;
    fila.scrollLeft = activo.offsetLeft - (fila.clientWidth - activo.offsetWidth) / 2;
  }
}

function pestana(texto, href, activo) {
  return `
    <li>
      <a class="filtros__pestana" href="${href}" ${activo ? 'aria-current="page"' : ''}>${esc(texto)}</a>
    </li>`;
}

function chip(texto, href, activo) {
  return `
    <li>
      <a class="chip chip--secundario" href="${href}" ${activo ? 'aria-current="page"' : ''}>${esc(texto)}</a>
    </li>`;
}
