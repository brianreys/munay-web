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

/** @typedef {{ slug: string, varianteId: string|null, cantidad?: number }} ItemConsulta */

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

/** Agrega la pieza con sus unidades (si ya estaba, no la repite: actualiza las unidades). */
export function agregarAConsulta(producto, variante, cantidad = 1) {
  const item = { slug: producto.slug, varianteId: variante?.id ?? null, ...(cantidad > 1 ? { cantidad } : {}) };
  if (estaEnConsulta(producto, variante)) {
    if (cantidad > 1) guardar(actual().map((i) => (mismo(i, producto, variante) ? item : i)));
    return;
  }
  guardar([...actual(), item]);
}

/**
 * Unidades pedidas de una pieza: nunca más que las que hay (si cuando se
 * agregó había 3 y ahora quedan 2, cuentan 2). Sin unidades contadas, 1.
 */
export function unidadesPedidas(item, variante) {
  const pedidas = Math.max(1, Math.floor(Number(item.cantidad) || 1));
  return variante?.enStock && variante.cantidad > 1 ? Math.min(pedidas, variante.cantidad) : 1;
}

/** Unidades de una pieza que ya está en la lista (null = no está). */
export function unidadesEnConsulta(producto, variante) {
  const item = actual().find((i) => mismo(i, producto, variante));
  return item ? unidadesPedidas(item, variante) : null;
}

/** Cambia las unidades de una pieza que ya está en la lista. */
export function cambiarUnidades(producto, variante, cantidad) {
  guardar(actual().map((i) => (mismo(i, producto, variante) ? { ...i, cantidad } : i)));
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
      return variante ? { producto, variante, cantidad: unidadesPedidas(item, variante) } : null;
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
  const lineas = piezas.map(({ producto, variante, cantidad = 1 }) => {
    const stock = variante.enStock ? '' : ' (sin stock: ¿va a volver a ingresar?)';
    const precio = cantidad > 1
      ? `${cantidad} × ${formatearPrecio(variante.precio)} = ${formatearPrecio(variante.precio * cantidad)}`
      : formatearPrecio(variante.precio);
    return `• ${nombrePieza(producto, variante)} — ${precio}${stock}\n  ${base}${rutaParaMensaje(producto, variante)}`;
  });
  // Total de las piezas con stock (las que no tienen no se pueden comprar
  // ahora). Con una sola pieza no hace falta: ya figura su precio.
  const conStock = piezas.filter((p) => p.variante.enStock);
  const total = conStock.length > 1
    ? [`Total: ${formatearPrecio(conStock.reduce((suma, p) => suma + p.variante.precio * (p.cantidad ?? 1), 0))}${conStock.length < piezas.length ? ' (sin las piezas sin stock)' : ''}`, '']
    : [];
  const pregunta = conStock.length ? '¿Están disponibles?' : '';
  return [`¡Hola! Me interesan estas piezas:`, '', ...lineas, '', ...total, pregunta].join('\n').trim();
}
