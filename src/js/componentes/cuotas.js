/**
 * Cuotas de Mercado Pago, debajo del precio: "3 cuotas de $X" y un enlace que
 * abre las demás. El total y el costo financiero se ven en Mercado Pago, al pagar.
 */

import { formatearPrecio } from '../utilidades/formato.js';

/** El plan que se destaca: 3 cuotas o, si no hay, el más parecido. */
export function planDestacado(cuotas) {
  const enCuotas = cuotas.filter((c) => c.cuotas > 1);
  return enCuotas.filter((c) => c.cuotas <= 3).at(-1) ?? enCuotas[0] ?? null;
}

const texto = (c) => `${c.cuotas} cuotas de ${formatearPrecio(c.valor)}`;

export function cuotasHtml(cuotas) {
  const plan = planDestacado(cuotas);
  if (!plan) return '';
  const otras = cuotas.filter((c) => c.cuotas > 1 && c !== plan);
  if (!otras.length) return `<p class="cuotas">${texto(plan)}</p>`;
  return `
    <details class="cuotas">
      <summary>${texto(plan)} o <span>consultá otras opciones de cuotas</span></summary>
      <ul>${otras.map((c) => `<li>${texto(c)}</li>`).join('')}</ul>
    </details>`;
}
