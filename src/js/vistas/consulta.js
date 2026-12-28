/**
 * Mi consulta: las piezas que se fueron juntando, para mandar un solo mensaje
 * por WhatsApp con todas. Ruta: #/consulta
 *
 * Con la compra online encendida es el carrito (#/carrito): lleva a pagar, y
 * WhatsApp queda solo si ninguna pieza tiene stock.
 */

import { ICONOS } from '../componentes/iconos.js';
import {
  EVENTO_CONSULTA,
  mensajeDeConsulta,
  nombrePieza,
  piezasDeConsulta,
  quitarDeConsulta,
  vaciarConsulta,
} from '../servicios/consulta.js';
import { PAGOS_ACTIVOS } from '../servicios/pagos.js';
import { enlaceWhatsapp, rutaProducto } from '../utilidades/enlaces.js';
import { formatearPrecio } from '../utilidades/formato.js';
import { esc } from '../utilidades/html.js';

const NOMBRE = PAGOS_ACTIVOS ? 'Mi carrito' : 'Mi consulta';

/** @type {import('../router.js').Vista} */
export function vistaConsulta({ contenedor, catalogo }) {
  const control = new AbortController();
  const { signal } = control;
  let enviada = false;

  function pintar() {
    const piezas = piezasDeConsulta(catalogo);
    if (!piezas.length) {
      contenedor.innerHTML = `
        <section class="seccion contenedor consulta">
          <header class="seccion__encabezado">
            <p class="sobretitulo">${NOMBRE}</p>
            <h1 class="seccion__titulo">${PAGOS_ACTIVOS ? 'Tu carrito está vacío' : 'Tu lista está vacía'}</h1>
          </header>
          <div class="vacio">
            <p>${PAGOS_ACTIVOS
              ? 'Cuando encuentres una pieza que te guste, tocá <strong>Agregar al carrito</strong>.'
              : `Mientras recorrés el catálogo, tocá <strong>Consultar</strong> en cada pieza que te guste y elegí
               <strong>Agregar y seguir viendo</strong>. Después mandás un solo mensaje con todas.`}</p>
            <a class="boton" href="#/productos">Ver productos</a>
          </div>
        </section>`;
      return;
    }

    const base = `${window.location.origin}${window.location.pathname}`;
    const mensaje = mensajeDeConsulta(piezas, base);
    // En el carrito solo suman las que se pueden comprar ahora
    const total = piezas.filter((p) => !PAGOS_ACTIVOS || p.variante.enStock).reduce((suma, p) => suma + p.variante.precio * p.cantidad, 0);
    const comprar = PAGOS_ACTIVOS && piezas.some((p) => p.variante.enStock);
    const unidades = piezas.reduce((suma, p) => suma + p.cantidad, 0);

    contenedor.innerHTML = `
      <section class="seccion contenedor consulta">
        <header class="seccion__encabezado">
          <p class="sobretitulo">${NOMBRE}</p>
          <h1 class="seccion__titulo">${unidades} ${unidades === 1 ? 'pieza' : 'piezas'}</h1>
        </header>

        <ul class="consulta__lista">
          ${piezas.map(piezaHtml).join('')}
        </ul>

        <div class="consulta__envio">
          <p class="consulta__total">Total: <strong>${formatearPrecio(total)}</strong></p>
          ${comprar ? `
          ${piezas.every((p) => p.variante.enStock) ? '' : '<p class="detalle__nota">Las piezas sin stock no se incluyen en la compra.</p>'}
          <a class="boton boton--ancho" href="#/comprar">Continuar con la compra</a>` : `
          <a class="boton boton--ancho" href="${enlaceWhatsapp(mensaje)}" target="_blank" rel="noopener" data-enviar data-medir-valor="${total}">
            ${ICONOS.whatsapp}<span>Enviar consulta por WhatsApp</span>
          </a>
          <p class="detalle__nota" data-nota role="status" ${enviada ? '' : 'hidden'}>
            ¿Ya la enviaste? Podés vaciar la lista para empezar otra.
          </p>`}
          <div class="consulta__acciones">
            <a class="boton-enlace" href="#/productos">← Seguir viendo</a>
            <button type="button" class="boton-enlace" data-vaciar>${PAGOS_ACTIVOS ? 'Vaciar carrito' : 'Vaciar lista'}</button>
          </div>
        </div>
      </section>`;
  }

  contenedor.addEventListener('click', (evento) => {
    const quitar = evento.target.closest('[data-quitar]');
    if (quitar) {
      quitarDeConsulta(quitar.dataset.slug, quitar.dataset.variante || null);
      return;
    }
    if (evento.target.closest('[data-vaciar]')) {
      if (confirm(PAGOS_ACTIVOS ? '¿Vaciar tu carrito?' : '¿Vaciar tu lista de consulta?')) vaciarConsulta();
      return;
    }
    const enviar = evento.target.closest('[data-enviar]');
    if (enviar) {
      enviada = true;
      contenedor.querySelector('[data-nota]').hidden = false;
    }
  }, { signal });

  window.addEventListener(EVENTO_CONSULTA, pintar, { signal });
  pintar();

  return {
    titulo: `${NOMBRE} · Munay`,
    seccion: null,
    limpiar: () => control.abort(),
  };
}

function piezaHtml({ producto, variante, cantidad }) {
  const foto = producto.fotos.find((f) => f.varianteId === variante.id) ?? producto.fotos[0];
  return `
    <li class="consulta__pieza">
      <a class="consulta__foto" href="${rutaProducto(producto, variante)}" tabindex="-1" aria-hidden="true">
        ${foto ? `<img src="${esc(foto.urlMini ?? foto.url)}" alt="" loading="lazy" decoding="async" />` : ''}
      </a>
      <div class="consulta__texto">
        <a href="${rutaProducto(producto, variante)}"><strong>${esc(nombrePieza(producto, variante))}</strong></a>
        <span>${cantidad > 1 ? `${cantidad} × ` : ''}${formatearPrecio(variante.precio)}${variante.enStock ? '' : ' · <span class="consulta__agotado">Sin stock</span>'}</span>
      </div>
      <button type="button" class="boton-enlace" data-quitar data-slug="${esc(producto.slug)}"
              data-variante="${esc(variante.id)}" aria-label="Quitar ${esc(nombrePieza(producto, variante))}">Quitar</button>
    </li>`;
}
