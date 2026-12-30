/**
 * Cuotas de Mercado Pago: el resumen debajo del precio y la tabla del
 * desplegable "Medios de pago". Los intereses los paga quien compra, así que
 * siempre se muestran el total y el costo financiero (CFT).
 */

import { formatearPrecio } from '../utilidades/formato.js';
import { esc } from '../utilidades/html.js';

/** El plan que se destaca: 3 cuotas o, si no hay, el más parecido. */
export function planDestacado(cuotas) {
  const enCuotas = cuotas.filter((c) => c.cuotas > 1);
  return enCuotas.filter((c) => c.cuotas <= 3).at(-1) ?? enCuotas[0] ?? null;
}

export function cuotasResumenHtml(cuotas) {
  const plan = planDestacado(cuotas);
  if (!plan) return '';
  return `
    <p class="cuotas-resumen">
      <strong>${plan.cuotas} cuotas de ${formatearPrecio(plan.valor)}</strong>
      <small>Total ${formatearPrecio(plan.total)}${plan.cft ? ` · CFT ${esc(plan.cft)}` : ''}</small>
      <button type="button" class="boton-enlace" data-ver-cuotas>Ver cuotas</button>
    </p>`;
}

export function cuotasTablaHtml(cuotas) {
  if (!planDestacado(cuotas)) return '';
  return `
    <table class="cuotas">
      <caption>Cuotas con tarjeta de crédito</caption>
      <thead><tr><th scope="col">Cuotas</th><th scope="col">Total</th><th scope="col">CFT / TEA</th></tr></thead>
      <tbody>
        ${cuotas.map((c) => `
          <tr>
            <th scope="row">${c.cuotas} de ${formatearPrecio(c.valor)}</th>
            <td>${formatearPrecio(c.total)}</td>
            <td>${c.cft ? `${esc(c.cft)}<small>${esc(c.tea)}</small>` : '–'}</td>
          </tr>`).join('')}
      </tbody>
    </table>
    <p class="cuotas__nota">${cuotas.some((c) => c.ejemplo) ? 'Valores inventados: esta es la versión de prueba.' : 'Valores para una tarjeta Visa. Pueden cambiar según tu tarjeta y tu banco: el valor final lo ves en Mercado Pago antes de pagar.'}</p>`;
}
