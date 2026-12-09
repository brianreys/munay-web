/**
 * Precios en lote: cálculo del precio nuevo y elección de productos.
 * Es la misma cuenta que hace la función `ajustar_precios` de la base
 * (migración 05), así la vista previa del panel muestra lo que va a pasar.
 */

/**
 * @typedef {Object} AjustePrecio
 * @property {string|null} categoriaId  null = todos los productos
 * @property {'porcentaje'|'monto'|'exacto'} tipo
 * @property {number} valor             10 = +10 % (o +$10); negativo para bajar.
 *                                      Con 'exacto', el precio nuevo (sin redondeo).
 * @property {number} redondeo          múltiplo del precio nuevo: 1, 10, 50, 100…
 */

/** Precio nuevo de una variante según el ajuste. Nunca queda negativo. */
export function calcularPrecio(precio, { tipo, valor, redondeo = 1 }) {
  if (tipo === 'exacto') return Math.max(0, Math.round(valor * 100) / 100);
  const base = tipo === 'porcentaje' ? precio * (1 + valor / 100) : precio + valor;
  const paso = redondeo > 0 ? redondeo : 1;
  // Se redondea primero a centavos para evitar errores de coma flotante (1.1 * 10000 = 11000.000000000002).
  return Math.max(0, Math.round(Math.round(base * 100) / 100 / paso) * paso);
}

/**
 * Productos alcanzados: todos, o los que tienen al menos una foto en la
 * categoría (o en una de sus subcategorías), igual que en la web.
 */
export function productosDeCategoria(productos, categorias, categoriaId) {
  if (!categoriaId) return productos;
  const ids = new Set([categoriaId, ...categorias.filter((c) => c.padreId === categoriaId).map((c) => c.id)]);
  return productos.filter((p) => p.fotos.some((f) => f.categorias.some((c) => ids.has(c))));
}
