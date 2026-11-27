/**
 * Mi consulta: las piezas que se fueron juntando, para mandar un solo mensaje
 * por WhatsApp o Instagram con todas. Ruta: #/consulta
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
import { enlaceInstagram, enlaceWhatsapp, rutaProducto } from '../utilidades/enlaces.js';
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
    const total = piezas.reduce((suma, p) => suma + p.variante.precio, 0);

    contenedor.innerHTML = `
      <section class="seccion contenedor consulta">
        <header class="seccion__encabezado">
          <p class="sobretitulo">Mi consulta</p>
          <h1 class="seccion__titulo">${piezas.length} ${piezas.length === 1 ? 'pieza' : 'piezas'}</h1>
          <p class="seccion__conteo">Mandanos un solo mensaje con todas y te respondemos por ahí.</p>
        </header>

        <ul class="consulta__lista">
          ${piezas.map(piezaHtml).join('')}
        </ul>

        <div class="consulta__envio">
          <p class="consulta__total">Total estimado: <strong>${formatearPrecio(total)}</strong></p>
          <a class="boton boton--ancho" href="${enlaceWhatsapp(mensaje)}" target="_blank" rel="noopener" data-enviar>
            ${ICONOS.whatsapp}<span>Enviar consulta por WhatsApp</span>
          </a>
          <a class="boton boton--contorno boton--ancho" href="${enlaceInstagram(mensaje)}" target="_blank" rel="noopener"
             data-enviar data-instagram data-mensaje="${esc(mensaje)}">
            ${ICONOS.instagram}<span>Enviar por Instagram</span>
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
      // Instagram no siempre carga el mensaje del enlace: se copia para pegarlo.
      if ('instagram' in enviar.dataset) {
        navigator.clipboard?.writeText(enviar.dataset.mensaje).catch(() => {});
        contenedor.querySelector('[data-nota]').textContent =
          'Copiamos tu consulta: si el chat se abre vacío, pegala y enviala. Después podés vaciar la lista.';
      }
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

function piezaHtml({ producto, variante }) {
  const foto = producto.fotos.find((f) => f.varianteId === variante.id) ?? producto.fotos[0];
  return `
    <li class="consulta__pieza">
      <a class="consulta__foto" href="${rutaProducto(producto, variante)}" tabindex="-1" aria-hidden="true">
        ${foto ? `<img src="${esc(foto.urlMini ?? foto.url)}" alt="" loading="lazy" decoding="async" />` : ''}
      </a>
      <div class="consulta__texto">
        <a href="${rutaProducto(producto, variante)}"><strong>${esc(nombrePieza(producto, variante))}</strong></a>
        <span>${formatearPrecio(variante.precio)}${variante.enStock ? '' : ' · <span class="consulta__agotado">Sin stock</span>'}</span>
      </div>
      <button type="button" class="boton-enlace" data-quitar data-slug="${esc(producto.slug)}"
              data-variante="${esc(variante.id)}" aria-label="Quitar ${esc(nombrePieza(producto, variante))}">Quitar</button>
    </li>`;
}
