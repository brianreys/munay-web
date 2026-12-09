/**
 * Orden de los productos elegido en el panel ("Ordenar productos" y
 * "Ordenar destacados").
 *
 * Se guarda en la tabla `ajustes` como dos listas de ids de producto:
 *  - `orden_productos`: el orden general. Ordenar una categoría reacomoda
 *    solo sus productos dentro de esta lista (los demás quedan donde estaban),
 *    así cada categoría respeta su orden y "Todos" también.
 *  - `orden_destacados`: el orden de los destacados (la Colección de inicio).
 * Los productos que no figuran (ej: los recién creados) van después, en el
 * orden de carga.
 */

export const CLAVE_ORDEN_PRODUCTOS = 'orden_productos';
export const CLAVE_ORDEN_DESTACADOS = 'orden_destacados';

/**
 * Lee las dos listas desde las filas de `ajustes` ({ clave, valor }).
 * @returns {{ productos: string[], destacados: string[] }}
 */
export function ordenDesdeFilas(filas = []) {
  const lista = (clave) => {
    let valor = filas.find((f) => f.clave === clave)?.valor;
    if (typeof valor === 'string') {
      try {
        valor = JSON.parse(valor);
      } catch {
        valor = null;
      }
    }
    return Array.isArray(valor) ? valor.filter((id) => typeof id === 'string') : [];
  };
  return { productos: lista(CLAVE_ORDEN_PRODUCTOS), destacados: lista(CLAVE_ORDEN_DESTACADOS) };
}

/**
 * Posición de cada id en la lista (los que no están, al final).
 * @returns {(id: string) => number}
 */
export function posicionEn(ids = []) {
  const posiciones = new Map(ids.map((id, i) => [id, i]));
  return (id) => posiciones.get(id) ?? Number.MAX_SAFE_INTEGER;
}

/**
 * Productos en el orden de la lista; los que no figuran, después, por `orden`
 * (el orden de carga) y nombre.
 */
export function ordenarProductos(productos, ids = []) {
  const posicion = posicionEn(ids);
  return [...productos].sort((a, b) =>
    posicion(a.id) - posicion(b.id) || (a.orden ?? 0) - (b.orden ?? 0) || a.nombre.localeCompare(b.nombre, 'es'));
}

/**
 * Lista general nueva después de ordenar una parte (una categoría): los
 * productos de esa parte ocupan los mismos lugares que antes, en el orden
 * nuevo; el resto no se mueve.
 * @param {string[]} general       todos los ids, en el orden actual
 * @param {string[]} parteOrdenada ids de la parte, en el orden nuevo
 */
export function reordenarParte(general, parteOrdenada) {
  const enParte = new Set(parteOrdenada);
  const cola = [...parteOrdenada];
  return general.map((id) => (enParte.has(id) ? cola.shift() : id));
}
