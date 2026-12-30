/**
 * Información de compra que se ve en TODOS los productos, debajo de la
 * descripción, en desplegables: "Envíos" y "Medios de pago". La web ya muestra
 * ahí el costo del envío y los medios de pago (vistas/producto-compra.js): esto
 * es un texto opcional que se agrega debajo.
 *
 * Se edita una sola vez en el panel (pestaña "Info de compra") y se guarda
 * como JSON en la tabla `ajustes` (clave `info_compra`): no hace falta
 * migración.
 */

export const CLAVE_INFO_COMPRA = 'info_compra';

/** Los desplegables, en el orden en que se muestran. */
export const APARTADOS_INFO_COMPRA = [
  { clave: 'envios', titulo: 'Envíos', ayuda: 'Texto opcional, debajo del costo de envío. Ej: qué días despachás.' },
  { clave: 'pagos', titulo: 'Medios de pago', ayuda: 'Texto opcional, debajo de Mercado Pago, transferencia y efectivo.' },
];

/** Lo que se ve mientras no se guarde otra cosa en el panel. */
export const INFO_COMPRA_PREDETERMINADA = { envios: '', pagos: '' };

/** Lee la información guardada en `ajustes` ({ clave, valor }). */
export function infoCompraDesdeFilas(filas = []) {
  let valor = filas.find((f) => f.clave === CLAVE_INFO_COMPRA)?.valor;
  if (typeof valor === 'string') {
    try {
      valor = JSON.parse(valor);
    } catch {
      valor = null;
    }
  }
  if (!valor || typeof valor !== 'object') return { ...INFO_COMPRA_PREDETERMINADA };
  return Object.fromEntries(APARTADOS_INFO_COMPRA.map(({ clave }) => [clave, typeof valor[clave] === 'string' ? valor[clave] : '']));
}
