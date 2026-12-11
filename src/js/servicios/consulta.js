/**
 * Lista de consulta: piezas que la persona va juntando mientras recorre la
 * web, para después mandar UN solo mensaje (WhatsApp o Instagram) con todas.
 *
 * Se guarda en el navegador (localStorage), así sigue ahí si cierra la
 * pestaña y vuelve más tarde. Solo se guardan el producto y la variante: el
 * nombre, el precio y el stock se leen siempre del catálogo actualizado.
 *
 * Cada cambio avisa con el evento `consulta:cambio` en `window`, para que el
 * encabezado y la barra de abajo muestren la cantidad al día.
 */

import { rutaParaMensaje } from '../utilidades/enlaces.js';
import { formatearPrecio } from '../utilidades/formato.js';

const CLAVE = 'munay-consulta';
export const EVENTO_CONSULTA = 'consulta:cambio';

/** @typedef {{ slug: string, varianteId: string|null }} ItemConsulta */

/** @returns {ItemConsulta[]} */
export function leerConsulta() {
  try {
    const lista = JSON.parse(localStorage.getItem(CLAVE) ?? '[]');
    return Array.isArray(lista) ? lista.filter((i) => i && typeof i.slug === 'string') : [];
  } catch {
    return [];
  }
}

function guardar(lista) {
  try {
    localStorage.setItem(CLAVE, JSON.stringify(lista));
  } catch {
    // Navegador sin almacenamiento (modo privado estricto): la lista dura lo que la página.
  }
  memoria = lista;
  window.dispatchEvent(new CustomEvent(EVENTO_CONSULTA, { detail: { cantidad: lista.length } }));
}

/** Copia en memoria por si localStorage no está disponible. */
let memoria = null;
const actual = () => memoria ?? leerConsulta();

const mismo = (item, producto, variante) => item.slug === producto.slug && item.varianteId === (variante?.id ?? null);

export function estaEnConsulta(producto, variante) {
  return actual().some((i) => mismo(i, producto, variante));
}

/** Agrega la pieza (si ya estaba, no la repite). */
export function agregarAConsulta(producto, variante) {
  if (estaEnConsulta(producto, variante)) return;
  guardar([...actual(), { slug: producto.slug, varianteId: variante?.id ?? null }]);
}

export function quitarDeConsulta(slug, varianteId) {
  guardar(actual().filter((i) => !(i.slug === slug && i.varianteId === varianteId)));
}

export function vaciarConsulta() {
  guardar([]);
}

/**
 * Piezas de la lista con sus datos del catálogo. Las que ya no están
 * publicadas se descartan.
 * @returns {Array<{ producto: Object, variante: Object }>}
 */
export function piezasDeConsulta(catalogo) {
  return actual()
    .map((item) => {
      const producto = catalogo.productos.find((p) => p.slug === item.slug);
      if (!producto) return null;
      const variante = producto.variantes.find((v) => v.id === item.varianteId) ?? producto.variantes[0];
      return variante ? { producto, variante } : null;
    })
    .filter(Boolean);
}

/** Cantidad de piezas de la lista (sin mirar el catálogo). */
export function cantidadEnConsulta() {
  return actual().length;
}

/** Nombre de la pieza: con la variante solo si el producto tiene varias. */
export function nombrePieza(producto, variante) {
  return variante && producto.variantes.length > 1 ? `${producto.nombre} (${variante.nombre})` : producto.nombre;
}

/**
 * Mensaje con todas las piezas, cada una con su link, para que quien
 * responda sepa exactamente de qué se habla.
 * @param {Array<{ producto, variante }>} piezas
 * @param {string} base  dirección de la web, ej: 'https://munay.com.ar/'
 */
export function mensajeDeConsulta(piezas, base) {
  const lineas = piezas.map(({ producto, variante }) => {
    const stock = variante.enStock ? '' : ' (sin stock: ¿va a volver a ingresar?)';
    return `• ${nombrePieza(producto, variante)} — ${formatearPrecio(variante.precio)}${stock}\n  ${base}${rutaParaMensaje(producto, variante)}`;
  });
  // Total de las piezas con stock (las que no tienen no se pueden comprar
  // ahora). Con una sola pieza no hace falta: ya figura su precio.
  const conStock = piezas.filter((p) => p.variante.enStock);
  const total = conStock.length > 1
    ? [`Total: ${formatearPrecio(conStock.reduce((suma, p) => suma + p.variante.precio, 0))}${conStock.length < piezas.length ? ' (sin las piezas sin stock)' : ''}`, '']
    : [];
  const pregunta = conStock.length ? '¿Están disponibles?' : '';
  return [`¡Hola! Me interesan estas piezas:`, '', ...lineas, '', ...total, pregunta].join('\n').trim();
}
