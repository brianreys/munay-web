/**
 * Información de compra que se ve en TODOS los productos, debajo de la
 * descripción, en desplegables: "Envíos", "Medios de pago" y "Cambios". Saca las dudas más comunes antes de consultar y da confianza.
 *
 * Se edita una sola vez en el panel (pestaña "Info de compra") y se guarda
 * como JSON en la tabla `ajustes` (clave `info_compra`): no hace falta
 * migración. Un desplegable sin texto no se muestra.
 */

export const CLAVE_INFO_COMPRA = 'info_compra';

/** Los desplegables, en el orden en que se muestran. */
export const APARTADOS_INFO_COMPRA = [
  { clave: 'envios', titulo: 'Envíos', ayuda: 'Zonas, costos, tiempos de entrega y desde dónde se envía.' },
  { clave: 'pagos', titulo: 'Medios de pago', ayuda: 'Transferencia, Mercado Pago, efectivo, descuentos, cuotas…' },
  { clave: 'cambios', titulo: 'Cambios', ayuda: 'Si se puede cambiar una pieza, en qué plazo y cómo.' },
];

/** Lo que se ve mientras no se guarde otra cosa en el panel. */
export const INFO_COMPRA_PREDETERMINADA = {
  envios: '<p>Enviamos a todo el país por correo, a domicilio o a sucursal. El costo se calcula con tu código postal antes de pagar.</p><p>En Tandil, el envío y el retiro son gratis: te contactaremos para coordinar en un plazo máximo de un día hábil.</p>',
  pagos: '<p>Tarjeta de crédito, débito o dinero en cuenta, a través de Mercado Pago.</p>',
  cambios: '<p>Tenés 10 días desde que recibís el pedido para arrepentirte de la compra. Si querés cambiar una pieza, escribinos.</p>',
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
