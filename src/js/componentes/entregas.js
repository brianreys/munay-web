/**
 * Opciones de entrega, agrupadas en "Envío a domicilio" y "Retirar por". En la
 * página del producto solo informan; en la compra se elige una.
 */

import { formatearPrecio } from '../utilidades/formato.js';
import { esc } from '../utilidades/html.js';
import { ICONOS } from './iconos.js';

/** Siempre disponible, con cualquier código postal. */
export const RETIRO_TANDIL = {
  id: 'retiro', tipo: 'retiro', nombre: 'Punto de retiro en Tandil, Buenos Aires', precio: 0, llega: null,
  detalle: 'Una vez que finalices la compra, te escribimos para coordinar la entrega.',
};
/** Cuando ningún correo pudo dar un precio. */
export const A_COORDINAR = {
  id: 'coordinar', tipo: 'domicilio', nombre: 'Envío a coordinar', precio: null, llega: null,
  detalle: 'No pudimos calcular el costo para ese destino. No está incluido en el total: te escribimos para coordinarlo.',
};

const formatoFecha = new Intl.DateTimeFormat('es-AR', { weekday: 'long', day: 'numeric', month: 'long' });

function plazo({ tipo, llega }) {
  if (tipo === 'retiro') return 'Retirás hoy';
  if (!llega) return '';
  const fecha = formatoFecha.format(new Date(llega));
  return tipo === 'sucursal' ? `Retirás aprox. el ${fecha}` : `Llega aprox. el ${fecha}`;
}

function opcionHtml(opcion, elegir, elegida) {
  const etiqueta = elegir ? 'label' : 'div';
  const cuando = plazo(opcion);
  return `
    <${etiqueta} class="entrega${elegir ? ' entrega--elegible' : ''}">
      ${elegir ? `<input type="radio" name="opcionEnvio" value="${esc(opcion.id)}" ${opcion.id === elegida ? 'checked' : ''} />` : ''}
      <span class="entrega__texto">
        <strong>${esc(opcion.nombre)}</strong>
        ${cuando ? `<small class="entrega__plazo">${ICONOS.reloj}${esc(cuando)}</small>` : ''}
        <small>${esc(opcion.detalle)}</small>
      </span>
      <span class="entrega__precio">${opcion.precio === null ? 'A coordinar' : opcion.precio ? formatearPrecio(opcion.precio) : 'Gratis'}</span>
    </${etiqueta}>`;
}

/**
 * @param {Array} opciones  las de `cotizarEnvio` más RETIRO_TANDIL o A_COORDINAR
 * @param {{ elegir?: boolean, elegida?: string }} [ajustes]
 */
export function entregasHtml(opciones, { elegir = false, elegida = '' } = {}) {
  const grupo = (icono, titulo, lista) => (lista.length ? `
    <div class="entregas__grupo" ${elegir ? `role="group" aria-label="${titulo}"` : ''}>
      <p class="entregas__titulo">${icono}<span>${titulo}</span></p>
      <div class="entregas__lista">${lista.map((o) => opcionHtml(o, elegir, elegida)).join('')}</div>
    </div>` : '');
  return `
    <div class="entregas">
      ${grupo(ICONOS.camion, 'Envío a domicilio', opciones.filter((o) => o.tipo === 'domicilio'))}
      ${grupo(ICONOS.ubicacion, 'Retirar por', opciones.filter((o) => o.tipo !== 'domicilio'))}
    </div>`;
}
