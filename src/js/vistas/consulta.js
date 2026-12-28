/**
 * Mi consulta: las piezas que se fueron juntando, para mandar un solo mensaje
 * por WhatsApp con todas. Ruta: #/consulta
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
            <p class="sobretitulo">Mi consulta</p>
            <h1 class="seccion__titulo">Tu lista está vacía</h1>
          </header>
          <div class="vacio">
            <p>Mientras recorrés el catálogo, tocá <strong>Consultar</strong> en cada pieza que te guste y elegí
               <strong>Agregar y seguir viendo</strong>. Después mandás un solo mensaje con todas.</p>
            <a class="boton" href="#/productos">Ver productos</a>
          </div>
        </section>`;
      return;
    }

    const base = `${window.location.origin}${window.location.pathname}`;
    const mensaje = mensajeDeConsulta(piezas, base);
    const total = piezas.reduce((suma, p) => suma + p.variante.precio * p.cantidad, 0);
    const comprar = PAGOS_ACTIVOS && piezas.some((p) => p.variante.enStock);
    const unidades = piezas.reduce((suma, p) => suma + p.cantidad, 0);

    contenedor.innerHTML = `
      <section class="seccion contenedor consulta">
        <header class="seccion__encabezado">
          <p class="sobretitulo">Mi consulta</p>
          <h1 class="seccion__titulo">${unidades} ${unidades === 1 ? 'pieza' : 'piezas'}</h1>
        </header>

        <ul class="consulta__lista">
          ${piezas.map(piezaHtml).join('')}
        </ul>

        <div class="consulta__envio">
          <p class="consulta__total">Total: <strong>${formatearPrecio(total)}</strong></p>
          ${comprar ? '<a class="boton boton--ancho" href="#/comprar">Comprar online</a>' : ''}
          <a class="boton boton--ancho${comprar ? ' boton--contorno' : ''}" href="${enlaceWhatsapp(mensaje)}" target="_blank" rel="noopener" data-enviar data-medir-valor="${total}">
            ${ICONOS.whatsapp}<span>Enviar consulta por WhatsApp</span>
          </a>
          <p class="detalle__nota" data-nota role="status" ${enviada ? '' : 'hidden'}>
            ¿Ya la enviaste? Podés vaciar la lista para empezar otra.
          </p>
          <div class="consulta__acciones">
            <a class="boton-enlace" href="#/productos">← Seguir viendo</a>
            <button type="button" class="boton-enlace" data-vaciar>Vaciar lista</button>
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
      if (confirm('¿Vaciar tu lista de consulta?')) vaciarConsulta();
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
    titulo: 'Mi consulta · Munay',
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
