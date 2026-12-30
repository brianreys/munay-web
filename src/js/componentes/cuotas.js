/**
 * Cuotas de Mercado Pago, debajo del precio: "3 cuotas de $X" y "Ver más
 * opciones", que abre una ventana con todas las cuotas y los demás medios de pago.
 */

import { formatearPrecio } from '../utilidades/formato.js';
import { esc } from '../utilidades/html.js';
import { ICONOS } from './iconos.js';

/** El plan que se destaca: 3 cuotas o, si no hay, el más parecido. */
export function planDestacado(cuotas) {
  const enCuotas = cuotas.filter((c) => c.cuotas > 1);
  return enCuotas.filter((c) => c.cuotas <= 3).at(-1) ?? enCuotas[0] ?? null;
}

export function cuotasHtml(cuotas) {
  const plan = planDestacado(cuotas);
  if (!plan) return '';
  return `
    <p class="cuotas">
      ${plan.cuotas} cuotas de ${formatearPrecio(plan.valor)}
      <button type="button" class="cuotas__ver" data-ver-cuotas aria-haspopup="dialog">Ver más opciones</button>
    </p>`;
}

const filaCuotas = (c) => `
  <li>
    <span><strong>${c.cuotas}</strong> cuotas de <strong>${formatearPrecio(c.valor)}</strong></span>
    <span class="medios-pago__costo">${[c.cft && `CFT: ${esc(c.cft)}`, c.tea && `TEA: ${esc(c.tea)}`].filter(Boolean).join(' | ')}</span>
    <span class="medios-pago__total"><strong>Total</strong> ${formatearPrecio(c.total)}</span>
  </li>`;

const filaMedio = (nombre, precio) => `
  <li><span>${nombre}</span><span class="medios-pago__total"><strong>${formatearPrecio(precio)}</strong></span></li>`;

/**
 * Ventana "Medios de pago", en el centro de la pantalla.
 * @param {{ precio: number, cuotas: Array, signal: AbortSignal }} opciones  signal: la cierra al salir del producto
 */
export function abrirMediosDePago({ precio, cuotas, signal }) {
  const ventana = document.createElement('dialog');
  ventana.className = 'medios-pago';
  ventana.setAttribute('aria-labelledby', 'medios-pago-titulo');
  ventana.innerHTML = `
    <div class="medios-pago__caja">
      <header class="medios-pago__cabecera">
        <h2 id="medios-pago-titulo">Medios de pago</h2>
        <button type="button" class="medios-pago__cerrar" data-cerrar aria-label="Cerrar">${ICONOS.cruz}</button>
      </header>
      <div class="medios-pago__cuerpo" tabindex="0" role="group" aria-labelledby="medios-pago-titulo">
        <h3>Tarjeta de crédito</h3>
        <div class="medios-pago__recuadro">
          <p>Total en 1 pago: <strong>${formatearPrecio(precio)}</strong></p>
          <p><strong>O pagá en</strong></p>
          <ul class="medios-pago__cuotas">${cuotas.filter((c) => c.cuotas > 1).map(filaCuotas).join('')}</ul>
          <p class="medios-pago__nota">A través de Mercado Pago. Valores de referencia con Visa: pueden cambiar según tu tarjeta.</p>
        </div>
        <h3>Otros medios</h3>
        <ul class="medios-pago__recuadro">
          ${filaMedio('Débito o dinero en cuenta de Mercado Pago', precio)}
          ${filaMedio('Transferencia', precio)}
          ${filaMedio('Efectivo, retirando en Tandil', precio)}
        </ul>
        <p class="medios-pago__nota">Los importes no incluyen el envío.</p>
      </div>
    </div>`;

  const cerrar = () => ventana.close();
  ventana.addEventListener('click', (evento) => {
    // La caja ocupa toda la ventana: un toque directo en ella es en el fondo oscurecido.
    if (evento.target === ventana || evento.target.closest('[data-cerrar]')) cerrar();
  });
  // En iPhone, deslizar el dedo por fuera de la lista podía mover la página de atrás.
  ventana.addEventListener('touchmove', (evento) => {
    if (!evento.target.closest('.medios-pago__cuerpo')) evento.preventDefault();
  }, { passive: false });
  ventana.addEventListener('close', () => {
    signal.removeEventListener('abort', cerrar);
    ventana.remove();
  });
  signal.addEventListener('abort', cerrar);
  document.body.append(ventana);
  ventana.showModal();
}
