/**
 * Construcción de rutas internas (hash) y enlaces de contacto.
 * Centralizar las rutas acá evita tener URLs "escritas a mano" por todo el código.
 */

import { SITIO } from '../../config.js';
import { formatearPrecio } from './formato.js';

/**
 * Ruta al detalle de un producto, opcionalmente con una variante elegida. La
 * variante va por su número (corto, ej: /37); si todavía no tiene (antes de la
 * migración 09), por su código.
 */
export function rutaProducto(producto, variante = null) {
  const base = `#/producto/${producto.slug}`;
  return variante ? `${base}/${variante.numero ?? variante.id}` : base;
}

/**
 * Ruta para los mensajes: con varias variantes lleva a la elegida (con su
 * número, que es corto); si no, la del producto solo.
 */
export function rutaParaMensaje(producto, variante = null) {
  return variante?.numero != null && producto.variantes.length > 1 ? rutaProducto(producto, variante) : rutaProducto(producto);
}

/** Ruta al listado de una categoría (o a todos los productos si no hay categoría). */
export function rutaCategoria(categoria = null) {
  return categoria ? `#/productos/${categoria.rutaSlug}` : '#/productos';
}

/**
 * Enlace de WhatsApp con un mensaje prearmado.
 * @param {string} mensaje
 */
export function enlaceWhatsapp(mensaje = '') {
  const texto = mensaje ? `?text=${encodeURIComponent(mensaje)}` : '';
  return `https://wa.me/${SITIO.whatsapp.numero}${texto}`;
}

/**
 * Enlace al mensaje directo de Instagram con un texto prearmado.
 * Instagram no documenta oficialmente `?text=`: en algunas versiones de la
 * app carga el mensaje y en otras lo ignora. Por eso la vista de producto
 * además copia el mensaje al portapapeles al tocar el botón.
 * @param {string} mensaje
 */
export function enlaceInstagram(mensaje = '') {
  const texto = mensaje ? `?text=${encodeURIComponent(mensaje)}` : '';
  return `${SITIO.instagram.mensajeDirecto}${texto}`;
}

/** Dirección completa de la pieza (con la variante elegida), para mandar o compartir. */
export function urlCompleta(producto, variante = null) {
  return `${window.location.origin}${window.location.pathname}${rutaParaMensaje(producto, variante)}`;
}

/**
 * Mensaje de consulta para un producto. Incluye el link a la publicación
 * para que quien responda sepa exactamente de qué pieza se habla.
 */
export function mensajeConsulta(producto, variante, cantidad = 1) {
  const pieza = variante && producto.variantes.length > 1
    ? `${producto.nombre} (${variante.nombre})`
    : producto.nombre;
  const pregunta = variante && !variante.enStock
    ? '¿Va a volver a ingresar?'
    : '¿Está disponible?';
  // El enlace lleva a la variante exacta (ej: el modelo de gorra elegido)
  const url = urlCompleta(producto, variante);
  if (variante && cantidad > 1) {
    return `¡Hola! Me interesan ${cantidad} × ${pieza} (${formatearPrecio(variante.precio)} c/u, total ${formatearPrecio(variante.precio * cantidad)}). ¿Están disponibles?\n${url}`;
  }
  const precio = variante ? ` (${formatearPrecio(variante.precio)})` : '';
  return `¡Hola! Me interesa ${pieza}${precio}. ${pregunta}\n${url}`;
}
