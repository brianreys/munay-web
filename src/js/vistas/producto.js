/**
 * Detalle de producto: galería de fotos, selector de variantes, precio,
 * estado de stock y consulta.
 * Ruta: #/producto/<slug> o #/producto/<slug>/<id-variante>
 *
 * Galería: se cambia de foto deslizando con el dedo, con las flechas o con
 * las miniaturas.
 *
 * "Consultar" abre tres opciones:
 *  - Agregar y seguir viendo: suma la pieza a la lista de consulta y vuelve
 *    al listado (con los filtros y la posición como estaban).
 *  - Agregar y ver mi consulta: suma la pieza y abre la lista para enviarla.
 *  - Consultar solo por esta pieza: WhatsApp o Instagram con esta pieza.
 */

import { SITIO } from '../../config.js';
import { ICONOS } from '../componentes/iconos.js';
import { agregarAConsulta, cantidadEnConsulta, estaEnConsulta } from '../servicios/consulta.js';
import { categoriaDeProducto, fotosDeVariante } from '../servicios/catalogo.js';
import { enlaceInstagram, enlaceWhatsapp, mensajeConsulta, rutaCategoria, rutaProducto } from '../utilidades/enlaces.js';
import { formatearPrecio } from '../utilidades/formato.js';
import { esc, prefiereMenosMovimiento } from '../utilidades/html.js';
import { vistaNoEncontrado } from './no-encontrado.js';

/** @type {import('../router.js').Vista} */
export function vistaProducto(contexto) {
  const { contenedor, catalogo, parametros, anterior } = contexto;
  const [slug, idVariante] = parametros;

  const producto = catalogo.productos.find((p) => p.slug === slug);
  if (!producto) return vistaNoEncontrado(contexto);

  // Variante inicial: la de la URL, si no la primera con stock, si no la primera.
  let variante =
    producto.variantes.find((v) => v.id === idVariante) ??
    producto.variantes.find((v) => v.enStock) ??
    producto.variantes[0];

  contenedor.innerHTML = `
    <article class="detalle contenedor">
      ${migasHtml(catalogo, producto, anterior)}
      <div class="detalle__galeria" data-galeria></div>
      <div class="detalle__info" data-info></div>
      <dialog class="dialogo-consulta" data-dialogo-consulta aria-label="Consultar"></dialog>
    </article>
  `;

  const galeria = contenedor.querySelector('[data-galeria]');
  const info = contenedor.querySelector('[data-info]');
  const dialogo = contenedor.querySelector('[data-dialogo-consulta]');
  let fotos = [];
  let fotoActual = 0;

  function pintar() {
    fotos = fotosDeVariante(producto, variante);
    fotoActual = 0;
    galeria.innerHTML = galeriaHtml(fotos);
    info.innerHTML = infoHtml(producto, variante);
  }
  pintar();

  /** Muestra la foto `indice` (da la vuelta al llegar a la primera o la última). */
  function mostrarFoto(indice) {
    if (fotos.length < 2) return;
    fotoActual = (indice + fotos.length) % fotos.length;
    const foto = fotos[fotoActual];
    const principal = galeria.querySelector('[data-foto-principal]');
    principal.src = foto.url;
    principal.alt = foto.alt;
    galeria.querySelector('[data-posicion]').textContent = `${fotoActual + 1} / ${fotos.length}`;
    galeria.querySelectorAll('[data-miniatura]').forEach((boton, i) => {
      boton.setAttribute('aria-current', String(i === fotoActual));
      if (i === fotoActual) {
        boton.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: prefiereMenosMovimiento() ? 'auto' : 'smooth' });
      }
    });
  }

  // Interacciones (se desconectan al salir de la página con `control.abort()`).
  const control = new AbortController();
  const { signal } = control;

  // Deslizar con el dedo sobre la foto grande.
  let inicioX = null;
  let inicioY = null;
  galeria.addEventListener('touchstart', (e) => {
    if (!e.target.closest('.galeria__principal')) return;
    inicioX = e.touches[0].clientX;
    inicioY = e.touches[0].clientY;
  }, { signal, passive: true });
  galeria.addEventListener('touchend', (e) => {
    if (inicioX === null) return;
    const dx = e.changedTouches[0].clientX - inicioX;
    const dy = e.changedTouches[0].clientY - inicioY;
    // Solo si el gesto es más horizontal que vertical (si no, la persona está bajando la página).
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) mostrarFoto(fotoActual + (dx < 0 ? 1 : -1));
    inicioX = null;
  }, { signal });
  galeria.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') mostrarFoto(fotoActual - 1);
    if (e.key === 'ArrowRight') mostrarFoto(fotoActual + 1);
  }, { signal });

  // Tocar fuera de la tarjeta del diálogo lo cierra.
  dialogo.addEventListener('click', (evento) => {
    if (evento.target === dialogo) dialogo.close();
  }, { signal });

  contenedor.addEventListener('click', (evento) => {
    const flecha = evento.target.closest('[data-foto-ir]');
    if (flecha) {
      mostrarFoto(fotoActual + Number(flecha.dataset.fotoIr));
      return;
    }

    if (evento.target.closest('[data-abrir-consulta]')) {
      dialogo.innerHTML = dialogoConsultaHtml(producto, variante);
      dialogo.showModal();
      return;
    }
    if (evento.target.closest('[data-cerrar-dialogo]')) {
      dialogo.close();
      return;
    }
    const opcion = evento.target.closest('[data-opcion-consulta]')?.dataset.opcionConsulta;
    if (opcion === 'seguir' || opcion === 'ver') {
      agregarAConsulta(producto, variante);
      dialogo.close();
      if (opcion === 'ver') window.location.hash = '#/consulta';
      // Vuelve al listado del que se vino (el router restaura filtros y posición).
      else if (anterior && !anterior.startsWith('#/producto/') && !anterior.startsWith('#/consulta')) history.back();
      else window.location.hash = '#/productos';
      return;
    }
    if (opcion === 'solo') {
      dialogo.querySelector('[data-solo-esta]').hidden = false;
      dialogo.querySelector('[data-opciones]').hidden = true;
      dialogo.querySelector('[data-solo-esta] a')?.focus();
      return;
    }

    const botonVariante = evento.target.closest('[data-variante]');
    if (botonVariante) {
      variante = producto.variantes.find((v) => v.id === botonVariante.dataset.variante);
      // replaceState cambia la URL sin recargar la vista (y sin sumar al historial).
      history.replaceState(history.state, '', rutaProducto(producto, variante));
      pintar();
      info.querySelector(`[data-variante="${variante.id}"]`)?.focus();
      return;
    }

    const miniatura = evento.target.closest('[data-miniatura]');
    if (miniatura) mostrarFoto(Number(miniatura.dataset.miniatura));

    // Instagram no siempre carga el mensaje del enlace: se copia al
    // portapapeles para poder pegarlo en el chat (el enlace se abre igual).
    const instagram = evento.target.closest('[data-instagram]');
    if (instagram) {
      navigator.clipboard?.writeText(instagram.dataset.mensaje)
        .then(() => {
          dialogo.querySelector('[data-nota-instagram]').hidden = false;
        })
        .catch(() => {});
    }
  }, { signal });

  return {
    titulo: `${producto.nombre} · Munay`,
    seccion: 'productos',
    limpiar: () => control.abort(),
  };
}

/* -------------------------------------------------------------------------- */

/** Inicio / Productos / Categoría / Subcategoría / Producto. */
function migasHtml(catalogo, producto, anterior) {
  const categoria = categoriaDeProducto(catalogo, producto, anterior);
  const padre = categoria?.padreId ? catalogo.categoriasPorId.get(categoria.padreId) : null;
  const separador = '<span aria-hidden="true">/</span>';
  const enlaces = [
    '<a href="#/">Inicio</a>',
    '<a href="#/productos">Productos</a>',
    ...[padre, categoria].filter(Boolean).map((c) => `<a href="${rutaCategoria(c)}">${esc(c.nombre)}</a>`),
    `<span aria-current="page">${esc(producto.nombre)}</span>`,
  ];
  return `<nav class="migas" aria-label="Ubicación">${enlaces.join(` ${separador} `)}</nav>`;
}

function galeriaHtml(fotos) {
  if (!fotos.length) {
    return '<div class="galeria__principal galeria__principal--vacia"><span>munay.</span></div>';
  }

  const miniaturas = fotos.length > 1
    ? `<div class="galeria__miniaturas">
        ${fotos.map((foto, i) => `
          <button type="button" class="galeria__miniatura" data-miniatura="${i}"
                  aria-label="Ver foto ${i + 1}" ${i === 0 ? 'aria-current="true"' : ''}>
            <img src="${esc(foto.urlMini ?? foto.url)}" alt="" loading="lazy" decoding="async" />
          </button>`).join('')}
      </div>`
    : '';

  // Flechas sobre la foto (como en la portada) y "1 / 4" para saber que hay más.
  const controles = fotos.length > 1
    ? `<button type="button" class="galeria__flecha galeria__flecha--anterior" data-foto-ir="-1" aria-label="Foto anterior">${ICONOS.flechaIzquierda}</button>
       <button type="button" class="galeria__flecha galeria__flecha--siguiente" data-foto-ir="1" aria-label="Foto siguiente">${ICONOS.flechaDerecha}</button>
       <span class="galeria__posicion" data-posicion aria-live="polite">1 / ${fotos.length}</span>`
    : '';

  return `
    <div class="galeria__principal" ${fotos.length > 1 ? 'tabindex="0" aria-label="Fotos del producto: usá las flechas para cambiar"' : ''}>
      <img src="${esc(fotos[0].url)}" alt="${esc(fotos[0].alt)}" data-foto-principal />
      ${controles}
    </div>
    ${miniaturas}`;
}

/** Opciones del botón "Consultar". */
function dialogoConsultaHtml(producto, variante) {
  const mensaje = mensajeConsulta(producto, variante);
  const total = cantidadEnConsulta() + (estaEnConsulta(producto, variante) ? 0 : 1);
  return `
    <div class="dialogo-consulta__tarjeta">
      <button type="button" class="dialogo-consulta__cerrar" data-cerrar-dialogo aria-label="Cerrar">×</button>
      <h2 class="dialogo-consulta__titulo">¿Cómo querés consultar?</h2>
      <p class="dialogo-consulta__ayuda">Podés juntar varias piezas y mandarnos un solo mensaje.</p>

      <div class="dialogo-consulta__opciones" data-opciones>
        <button type="button" class="boton boton--ancho" data-opcion-consulta="seguir">Agregar y seguir viendo</button>
        <button type="button" class="boton boton--contorno boton--ancho" data-opcion-consulta="ver">
          Agregar y ver mi consulta${total > 1 ? ` (${total} piezas)` : ''}
        </button>
        <button type="button" class="boton-enlace" data-opcion-consulta="solo">Consultar solo por esta pieza</button>
      </div>

      <div class="dialogo-consulta__opciones" data-solo-esta hidden>
        <a class="boton boton--ancho" href="${enlaceWhatsapp(mensaje)}" target="_blank" rel="noopener">
          ${ICONOS.whatsapp}<span>${variante.enStock ? 'Consultar por WhatsApp' : 'Avisame cuando vuelva'}</span>
        </a>
        <a class="boton boton--contorno boton--ancho" href="${enlaceInstagram(mensaje)}" target="_blank" rel="noopener"
           data-instagram data-mensaje="${esc(mensaje)}">
          ${ICONOS.instagram}<span>Escribinos por Instagram</span>
        </a>
        <p class="detalle__nota" data-nota-instagram role="status" hidden>
          Copiamos tu consulta: si el chat se abre vacío, pegala y enviala.
        </p>
      </div>
    </div>`;
}

function infoHtml(producto, variante) {
  const parrafos = producto.descripcion
    .split('\n')
    .filter(Boolean)
    .map((p) => `<p>${esc(p)}</p>`)
    .join('');

  const selector = producto.variantes.length > 1
    ? `<fieldset class="variantes">
        <legend class="variantes__titulo">${esc(producto.etiquetaVariante)}</legend>
        <div class="variantes__opciones">
          ${producto.variantes.map((v) => `
            <button type="button" class="chip${v.enStock ? '' : ' chip--agotado'}"
                    data-variante="${esc(v.id)}" aria-pressed="${v.id === variante.id}">
              ${esc(v.nombre)}${v.enStock ? '' : '<span class="visualmente-oculto"> (sin stock)</span>'}
            </button>`).join('')}
        </div>
      </fieldset>`
    : '';

  const enLista = estaEnConsulta(producto, variante);

  return `
    <h1 class="detalle__nombre">${esc(producto.nombre)}</h1>
    <p class="detalle__precio">${formatearPrecio(variante.precio)}</p>
    ${variante.enStock
      ? '<p class="detalle__stock">Disponible</p>'
      : '<p class="detalle__stock detalle__stock--agotado"><span class="etiqueta etiqueta--en-linea">Sin stock</span></p>'}

    ${selector}

    <div class="detalle__acciones">
      <button type="button" class="boton boton--ancho" data-abrir-consulta>
        ${ICONOS.mensaje}<span>${variante.enStock ? 'Consultar' : 'Consultar disponibilidad'}</span>
      </button>
      ${enLista ? '<p class="detalle__nota">Esta pieza ya está en <a href="#/consulta">tu consulta</a>.</p>' : ''}
    </div>

    <div class="detalle__descripcion">${parrafos}</div>

    <p class="detalle__envio">${ICONOS.camion}<span>${SITIO.envios.titulo}. ${SITIO.envios.gratisLocal}. ${SITIO.envios.detalle}</span></p>
  `;
}
