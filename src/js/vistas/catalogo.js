/**
 * Listado de productos: todos, o filtrados por categoría / subcategoría.
 * Rutas: #/productos · #/productos/collares · #/productos/collares/escallas
 *
 * Arriba de la grilla hay una barra para ordenar (relevancia, precio, nombre,
 * más nuevos / más viejos) y filtrar (solo con stock, rango de precio).
 * Al volver atrás desde un producto, el orden y los filtros quedan como
 * estaban (el router guarda el estado y la posición de cada página).
 */

import { centrarFiltroActivo, filtrosHtml } from '../componentes/filtros.js';
import { activarRotacionDeFotos } from '../componentes/rotacion-fotos.js';
import { grillaHtml } from '../componentes/tarjeta.js';
import {
  buscarCategoria,
  tarjetasDeCategoria,
  tarjetasDeProductos,
} from '../servicios/catalogo.js';
import { esc } from '../utilidades/html.js';
import { vistaNoEncontrado } from './no-encontrado.js';

/** Precio que muestra una tarjeta: el de su variante, o el mínimo del producto. */
const precioDe = (t) => (t.variante ? t.variante.precio : t.producto.precioMin);
const disponible = (t) => (t.variante ? t.variante.enStock : !t.producto.sinStock);
/** Fecha de alta (si no se conoce, el orden de carga: más alto = más nuevo). */
const antiguedad = (t) => Date.parse(t.producto.creadoEn ?? '') || t.producto.orden;

/**
 * Opciones de "Ordenar por". `comparar` null = el orden de relevancia
 * (con stock primero, después los destacados, después el orden de carga).
 */
const ORDENES = [
  { id: 'relevancia', texto: 'Relevancia', comparar: null },
  { id: 'precio-asc', texto: 'Precio: menor a mayor', comparar: (a, b) => precioDe(a) - precioDe(b) },
  { id: 'precio-desc', texto: 'Precio: mayor a menor', comparar: (a, b) => precioDe(b) - precioDe(a) },
  { id: 'nombre-asc', texto: 'Nombre: A a Z', comparar: (a, b) => a.producto.nombre.localeCompare(b.producto.nombre, 'es') },
  { id: 'nombre-desc', texto: 'Nombre: Z a A', comparar: (a, b) => b.producto.nombre.localeCompare(a.producto.nombre, 'es') },
  { id: 'nuevos', texto: 'Más nuevos', comparar: (a, b) => antiguedad(b) - antiguedad(a) },
  { id: 'viejos', texto: 'Más viejos', comparar: (a, b) => antiguedad(a) - antiguedad(b) },
];

/** @type {import('../router.js').Vista} */
export function vistaCatalogo(contexto) {
  const { contenedor, catalogo, parametros, estado, guardarEstado } = contexto;
  const [slugPadre, slugHijo] = parametros;

  const categoria = slugPadre ? buscarCategoria(catalogo, slugPadre, slugHijo) : null;
  if (slugPadre && !categoria) return vistaNoEncontrado(contexto);
  // Link a una categoría renombrada: se corrige la dirección sin recargar.
  if (categoria && categoria.rutaSlug !== parametros.filter(Boolean).join('/')) {
    history.replaceState(history.state, '', `#/productos/${categoria.rutaSlug}`);
  }

  const tarjetas = categoria
    ? tarjetasDeCategoria(catalogo, categoria)
    : tarjetasDeProductos(catalogo.productos);

  const padre = categoria?.padreId ? catalogo.categoriasPorId.get(categoria.padreId) : null;
  const titulo = categoria ? categoria.nombre : 'Todos los productos';

  contenedor.innerHTML = `
    <section class="seccion contenedor">
      <header class="seccion__encabezado">
        ${padre ? `<p class="sobretitulo">${esc(padre.nombre)}</p>` : '<p class="sobretitulo">Catálogo</p>'}
        <h1 class="seccion__titulo">${esc(titulo)}</h1>
        <p class="seccion__conteo" data-conteo></p>
      </header>
      ${filtrosHtml(catalogo, categoria)}
      ${tarjetas.length ? herramientasHtml() : ''}
      <div data-grilla></div>
    </section>
  `;

  const grilla = contenedor.querySelector('[data-grilla]');
  const conteo = contenedor.querySelector('[data-conteo]');
  const herramientas = contenedor.querySelector('[data-herramientas]');
  let detenerRotacion = () => {};

  // Filtros y orden de la última vez que se vio esta página (al volver atrás).
  if (herramientas && estado) {
    const controles = herramientas.elements;
    controles.orden.value = estado.orden ?? ORDENES[0].id;
    controles.disponibles.checked = Boolean(estado.disponibles);
    controles.minimo.value = estado.minimo ?? '';
    controles.maximo.value = estado.maximo ?? '';
  }
  centrarFiltroActivo(contenedor);

  /** Aplica filtros y orden, y redibuja la grilla. */
  function pintar() {
    const controles = herramientas?.elements;
    const orden = ORDENES.find((o) => o.id === controles?.orden.value) ?? ORDENES[0];
    const soloDisponibles = controles?.disponibles.checked ?? false;
    const minimo = Number(controles?.minimo.value) || 0;
    const maximo = Number(controles?.maximo.value) || Infinity;

    const visibles = tarjetas.filter((t) =>
      (!soloDisponibles || disponible(t)) && precioDe(t) >= minimo && precioDe(t) <= maximo);
    if (orden.comparar) visibles.sort(orden.comparar);

    guardarEstado?.({
      orden: orden.id,
      disponibles: soloDisponibles,
      minimo: controles?.minimo.value ?? '',
      maximo: controles?.maximo.value ?? '',
    });

    conteo.textContent = `${visibles.length} ${visibles.length === 1 ? 'pieza' : 'piezas'}`;
    detenerRotacion();
    grilla.innerHTML = visibles.length || !tarjetas.length
      ? grillaHtml(visibles)
      : `<div class="vacio">
           <p class="vacio__titulo">Ninguna pieza coincide</p>
           <p>Probá cambiar los filtros.</p>
         </div>`;
    detenerRotacion = activarRotacionDeFotos(grilla);
  }

  herramientas?.addEventListener('input', pintar);
  herramientas?.addEventListener('submit', (e) => e.preventDefault());
  pintar();

  return {
    titulo: `${titulo} · Munay`,
    seccion: 'productos',
    limpiar: () => detenerRotacion(),
  };
}

/** Barra de ordenar y filtrar. */
function herramientasHtml() {
  return `
    <form class="herramientas" data-herramientas aria-label="Ordenar y filtrar">
      <div class="herramientas__filtros">
        <label class="herramientas__casilla">
          <input type="checkbox" name="disponibles" />
          <span>Solo con stock</span>
        </label>
        <fieldset class="herramientas__precio">
          <legend>Precio</legend>
          <input type="number" name="minimo" min="0" step="500" inputmode="numeric" placeholder="Desde" aria-label="Precio desde" />
          <span aria-hidden="true">–</span>
          <input type="number" name="maximo" min="0" step="500" inputmode="numeric" placeholder="Hasta" aria-label="Precio hasta" />
        </fieldset>
      </div>
      <label class="herramientas__orden">
        <span>Ordenar por</span>
        <select name="orden">
          ${ORDENES.map((o) => `<option value="${o.id}">${o.texto}</option>`).join('')}
        </select>
      </label>
    </form>`;
}
