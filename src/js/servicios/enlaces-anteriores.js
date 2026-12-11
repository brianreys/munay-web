/**
 * Enlaces anteriores de productos.
 *
 * Cuando el panel regenera el enlace de un producto (ej: /producto/iii →
 * /producto/collar-cordon-agata-negra), el enlace viejo se anota acá para que
 * los links que ya se compartieron sigan llevando al producto.
 *
 * Se guarda en la tabla `ajustes` (clave 'enlaces_anteriores') como
 * { enlaceViejo: idDelProducto, ... }.
 */

export const CLAVE_ENLACES_ANTERIORES = 'enlaces_anteriores';

/** @returns {Object<string, string>} enlace viejo → id de producto */
export function enlacesDesdeFilas(filas = []) {
  const valor = filas.find((f) => f.clave === CLAVE_ENLACES_ANTERIORES)?.valor;
  return valor && typeof valor === 'object' ? { ...valor } : {};
}
