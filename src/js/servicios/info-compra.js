/**
 * Información de compra que se ve en TODOS los productos, debajo de la
 * descripción, en desplegables: "Envíos", "Medios de pago" y "Cuidados de la
 * pieza". Saca las dudas más comunes antes de consultar y da confianza.
 *
 * Se edita una sola vez en el panel (pestaña "Info de compra") y se guarda
 * como JSON en la tabla `ajustes` (clave `info_compra`): no hace falta
 * migración. Un desplegable sin texto no se muestra.
 */

import { SITIO } from '../../config.js';
import { esc } from '../utilidades/html.js';

export const CLAVE_INFO_COMPRA = 'info_compra';

/** Los desplegables, en el orden en que se muestran. */
export const APARTADOS_INFO_COMPRA = [
  { clave: 'envios', titulo: 'Envíos', ayuda: 'Zonas, costos, tiempos de entrega y desde dónde se envía.' },
  { clave: 'pagos', titulo: 'Medios de pago', ayuda: 'Transferencia, Mercado Pago, efectivo, descuentos, cuotas…' },
  { clave: 'cuidados', titulo: 'Cuidados de la pieza', ayuda: 'Cómo guardarla y limpiarla, qué evitar (agua, perfume…).' },
  { clave: 'cambios', titulo: 'Cambios', ayuda: 'Si se puede cambiar una pieza, en qué plazo y cómo.' },
];

/** Mientras no se guarde nada: el texto de envíos que ya estaba en la web (config.js). */
export const INFO_COMPRA_PREDETERMINADA = {
  envios: `<p>${esc(SITIO.envios.titulo)}. ${esc(SITIO.envios.gratisLocal)}. ${esc(SITIO.envios.detalle)}</p>`,
  pagos: '',
  cuidados: '',
  cambios: '',
};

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
