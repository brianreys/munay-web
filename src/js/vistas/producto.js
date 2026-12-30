/**
 * Detalle de producto: galería de fotos, selector de variantes, precio,
 * estado de stock y consulta.
 * Ruta: #/producto/<slug> o #/producto/<slug>/<id-variante>
 *
 * Galería: se cambia de foto deslizando con el dedo, con las flechas o con
 * las miniaturas. Tocar la foto la abre a pantalla completa con zoom
 * (componentes/visor-fotos.js).
 *
 * "Consultar" abre dos opciones:
 *  - Consultar por WhatsApp: si la lista de consulta está vacía, mensaje con
 *    esta pieza sola; si ya tenía piezas, la suma y abre la lista (#/consulta)
 *    para mandar todas juntas.
 *  - Agregar y seguir viendo: suma la pieza a la lista de consulta y vuelve
 *    al listado (con los filtros y la posición como estaban).
 *
 * Con la compra online encendida hay un solo botón: "Agregar al carrito" (la
 * persona se queda en la página) o, si no hay stock, "Consultar disponibilidad".
 *
 * Debajo, "Productos similares": otros de la misma categoría.
 */

import { abrirMediosDePago, cuotasHtml } from '../componentes/cuotas.js';
import { ICONOS } from '../componentes/iconos.js';
import { activarRotacionDeFotos } from '../componentes/rotacion-fotos.js';
import { tarjetaHtml } from '../componentes/tarjeta.js';
import { abrirVisorDeFotos } from '../componentes/visor-fotos.js';
import { agregarAConsulta, cambiarUnidades, cantidadEnConsulta, estaEnConsulta, unidadesEnConsulta } from '../servicios/consulta.js';
import { cotizarCuotas, PAGOS_ACTIVOS, RUTA_LISTA } from '../servicios/pagos.js';
import { medirAgregadoAConsulta, medirCompartido, medirProductoVisto } from '../servicios/medicion.js';
import { categoriaDeProducto, fotosDeVariante, productosSimilares } from '../servicios/catalogo.js';
import { enlaceWhatsapp, mensajeConsulta, rutaCategoria, rutaProducto, urlCompleta } from '../utilidades/enlaces.js';
import { formatearPrecio } from '../utilidades/formato.js';
import { esc, prefiereMenosMovimiento } from '../utilidades/html.js';
import { textoEnriquecidoHtml } from '../utilidades/texto-enriquecido.js';
import { vistaNoEncontrado } from './no-encontrado.js';
import { crearEnvioProducto } from './producto-envio.js';

/** @type {import('../router.js').Vista} */
export function vistaProducto(contexto) {
  const { contenedor, catalogo, parametros, anterior } = contexto;
  const [slug, idVariante] = parametros;

  // Un enlace viejo (de antes de regenerar los enlaces) lleva al producto y
  // la dirección se corrige sola.
  const idAnterior = catalogo.enlacesAnteriores?.[slug];
  const producto = catalogo.productos.find((p) => p.slug === slug)
    ?? (idAnterior ? catalogo.productos.find((p) => p.id === idAnterior) : undefined);
  if (!producto) return vistaNoEncontrado(contexto);

  // Variante inicial: la de la URL (por su número o, en enlaces viejos, por su
  // código largo), si no la primera con stock, si no la primera.
  let variante =
    producto.variantes.find((v) => (v.numero != null && String(v.numero) === idVariante) || v.id === idVariante) ??
    producto.variantes.find((v) => v.enStock) ??
    producto.variantes[0];
  if (producto.slug !== slug) {
    history.replaceState(history.state, '', rutaProducto(producto, idVariante ? variante : null));
  }

  contenedor.innerHTML = `
    <article class="detalle contenedor">
      ${migasHtml(catalogo, producto, anterior)}
      <div class="detalle__galeria" data-galeria></div>
      <div class="detalle__info" data-info></div>
    </article>
    <div class="barra-producto" data-barra-producto hidden></div>
    ${similaresHtml(productosSimilares(catalogo, producto, anterior))}
  `;

  const galeria = contenedor.querySelector('[data-galeria]');
  const info = contenedor.querySelector('[data-info]');
  const barra = contenedor.querySelector('[data-barra-producto]');

  // Interacciones (se desconectan al salir de la página con `control.abort()`).
  const control = new AbortController();
  const { signal } = control;

  // En celular, mientras los botones de consulta todavía están más abajo (fuera
  // de la pantalla o cortados por el borde), aparece una barra fija abajo con el precio y el botón de
  // WhatsApp. Una vez que se los pasó bajando, no vuelve (abajo queda la barra
  // de "Tu consulta", si hay piezas).
  // Al entrar a la página la barra llega junto con todo lo demás; solo se
  // desliza desde abajo cuando aparece al hacer scroll.
  // La primera vez se calcula después de que la página subió al principio
  // (antes, la posición todavía es la de la página anterior).
  let primeraVez = true;
  function vigilarBotones(evento) {
    const botones = info.querySelector('[data-acciones]');
    // Mientras los botones no se vean completos (aunque se asomen), va la barra.
    const todaviaAbajo = Boolean(botones) && botones.getBoundingClientRect().bottom > window.innerHeight;
    if (barra.hidden !== !todaviaAbajo) {
      barra.classList.toggle('barra-producto--desliza', evento?.type === 'scroll' && !primeraVez);
      barra.hidden = !todaviaAbajo;
    }
    primeraVez = false;
    document.body.classList.toggle('con-barra-producto', todaviaAbajo);
  }
  let fotos = [];
  let fotoActual = 0;
  let cantidad = unidadesIniciales(); // unidades elegidas (solo si hay más de una en stock)

  /** Si la pieza ya está en el carrito, el selector arranca con esas unidades. */
  function unidadesIniciales() {
    return (PAGOS_ACTIVOS && unidadesEnConsulta(producto, variante)) || 1;
  }

  const envio = PAGOS_ACTIVOS ? crearEnvioProducto({ producto, signal }) : null;

  async function mostrarCuotas() {
    const { id, precio, enStock } = variante;
    const caja = info.querySelector('[data-cuotas]');
    if (!caja || !enStock) return;
    const cuotas = await cotizarCuotas(precio);
    if (signal.aborted || variante.id !== id) return;
    caja.innerHTML = cuotasHtml(cuotas);
    caja.querySelector('[data-ver-cuotas]')?.addEventListener('click', () => abrirMediosDePago({ precio, cuotas, signal }));
  }

  function pintar() {
    cantidad = Math.min(cantidad, maximoUnidades(variante));
    fotos = fotosDeVariante(producto, variante);
    fotoActual = 0;
    galeria.innerHTML = galeriaHtml(fotos);
    info.innerHTML = infoHtml(producto, variante, cantidad);
    if (envio) {
      info.append(envio.elemento); // es siempre el mismo: conserva el código postal
      envio.cambiarVariante(variante);
    }
    mostrarCuotas();
    barra.innerHTML = barraProductoHtml(producto, variante, cantidad);
    requestAnimationFrame(vigilarBotones);
    const principal = fotoPrincipalVisible(galeria);
    if (principal) ponerFoto(principal, fotos[0]);
    conectarCarrusel();
  }

  // Carrusel: el "1 / 3" de abajo sigue a la foto que quedó a la vista.
  function conectarCarrusel() {
    const carrusel = galeria.querySelector('[data-carrusel]');
    if (!carrusel) return;
    const contador = galeria.querySelector('[data-contador]');
    carrusel.addEventListener('scroll', () => {
      const diapositivas = [...carrusel.children];
      const cerca = diapositivas.reduce((mejor, d, i) =>
        (Math.abs(d.offsetLeft - carrusel.scrollLeft) < Math.abs(diapositivas[mejor].offsetLeft - carrusel.scrollLeft) ? i : mejor), 0);
      if (cerca !== fotoActual) {
        fotoActual = cerca;
        contador.textContent = `${cerca + 1} / ${fotos.length}`;
      }
      // Flechas de abajo (compu): se apagan en la primera y en la última foto.
      const fin = carrusel.scrollWidth - carrusel.clientWidth - 2;
      galeria.querySelector('[data-carrusel-ir="-1"]').disabled = carrusel.scrollLeft <= 2;
      galeria.querySelector('[data-carrusel-ir="1"]').disabled = carrusel.scrollLeft >= fin;
    }, { signal, passive: true });
  }
  pintar();
  medirProductoVisto(producto, variante);

  /** Muestra la foto `indice` (da la vuelta al llegar a la primera o la última). */
  function mostrarFoto(indice) {
    if (fotos.length < 2) return;
    fotoActual = (indice + fotos.length) % fotos.length;
    const foto = fotos[fotoActual];
    const carrusel = galeria.querySelector('[data-carrusel]');
    if (carrusel?.getClientRects().length) {
      carrusel.scrollTo({ left: carrusel.children[fotoActual].offsetLeft, behavior: prefiereMenosMovimiento() ? 'auto' : 'smooth' });
      galeria.querySelector('[data-contador]').textContent = `${fotoActual + 1} / ${fotos.length}`;
      return;
    }
    ponerFoto(galeria.querySelector('[data-foto-principal]'), foto);
    galeria.querySelector('[data-posicion]').textContent = `${fotoActual + 1} / ${fotos.length}`;
    galeria.querySelectorAll('[data-miniatura]').forEach((boton, i) => {
      boton.setAttribute('aria-current', String(i === fotoActual));
      if (i === fotoActual) {
        boton.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: prefiereMenosMovimiento() ? 'auto' : 'smooth' });
      }
    });
  }

  window.addEventListener('scroll', vigilarBotones, { signal, passive: true });
  window.addEventListener('resize', vigilarBotones, { signal, passive: true });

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
    if (e.key === 'Enter' && e.target.matches('.galeria__principal') && fotos.length) abrirVisorDeFotos(fotos, fotoActual, mostrarFoto);
  }, { signal });


  contenedor.addEventListener('click', (evento) => {
    const flecha = evento.target.closest('[data-foto-ir]');
    if (flecha) {
      mostrarFoto(fotoActual + Number(flecha.dataset.fotoIr));
      return;
    }
    const irCarrusel = evento.target.closest('[data-carrusel-ir]');
    if (irCarrusel) {
      const destino = Math.min(Math.max(fotoActual + Number(irCarrusel.dataset.carruselIr), 0), fotos.length - 1);
      mostrarFoto(destino);
      return;
    }
    const diapositiva = evento.target.closest('[data-diapositiva]');
    if (diapositiva) {
      abrirVisorDeFotos(fotos, Number(diapositiva.dataset.diapositiva), mostrarFoto);
      return;
    }
    if (evento.target.closest('[data-foto-principal]')) {
      abrirVisorDeFotos(fotos, fotoActual, mostrarFoto);
      return;
    }

    const paso = evento.target.closest('[data-cantidad-paso]');
    if (paso) {
      cantidad = Math.min(Math.max(cantidad + Number(paso.dataset.cantidadPaso), 1), maximoUnidades(variante));
      if (PAGOS_ACTIVOS && estaEnConsulta(producto, variante)) cambiarUnidades(producto, variante, cantidad);
      actualizarCantidad();
      return;
    }
    const compartir = evento.target.closest('[data-compartir]');
    if (compartir) {
      compartirPieza(compartir);
      return;
    }

    if (evento.target.closest('[data-agregar-consulta]')) {
      agregarAConsulta(producto, variante, cantidad);
      medirAgregadoAConsulta(producto, variante, cantidad);
      if (PAGOS_ACTIVOS) {
        actualizarBotones(evento.target.closest('[data-barra-producto]') ? barra : info);
        return;
      }
      // Vuelve al listado del que se vino (el router restaura filtros y posición).
      if (anterior && !anterior.startsWith('#/producto/') && !anterior.startsWith('#/consulta')) history.back();
      else window.location.hash = '#/productos';
      return;
    }
    // WhatsApp con piezas ya juntadas: se suma esta y se va a la lista.
    // Si la lista está vacía, el enlace abre WhatsApp con esta pieza sola.
    if (evento.target.closest('[data-whatsapp-pieza]') && !PAGOS_ACTIVOS && cantidadEnConsulta() > 0) {
      evento.preventDefault();
      agregarAConsulta(producto, variante, cantidad);
      medirAgregadoAConsulta(producto, variante, cantidad);
      window.location.hash = '#/consulta';
      return;
    }

    const botonVariante = evento.target.closest('[data-variante]');
    if (botonVariante) {
      variante = producto.variantes.find((v) => v.id === botonVariante.dataset.variante);
      cantidad = unidadesIniciales();
      medirProductoVisto(producto, variante);
      // replaceState cambia la URL sin recargar la vista (y sin sumar al historial).
      history.replaceState(history.state, '', rutaProducto(producto, variante));
      pintar();
      info.querySelector(`[data-variante="${variante.id}"]`)?.focus();
      return;
    }

    const miniatura = evento.target.closest('[data-miniatura]');
    if (miniatura) mostrarFoto(Number(miniatura.dataset.miniatura));

  }, { signal });

  /** Después de agregar: los botones pasan a "Ver mi carrito" sin redibujar las fotos. */
  function actualizarBotones(conFoco) {
    info.querySelector('[data-acciones]').innerHTML = botonCarritoHtml(producto, variante);
    barra.innerHTML = barraProductoHtml(producto, variante, cantidad);
    conFoco.querySelector('[data-ver-carrito]')?.focus({ preventScroll: true });
  }

  /** Cambia las unidades sin volver a dibujar todo (no salta la foto ni el foco). */
  function actualizarCantidad() {
    const maximo = maximoUnidades(variante);
    info.querySelector('[data-cantidad-valor]').textContent = cantidad;
    info.querySelector('[data-cantidad-paso="-1"]').disabled = cantidad <= 1;
    info.querySelector('[data-cantidad-paso="1"]').disabled = cantidad >= maximo;
    const enlace = enlaceWhatsapp(mensajeConsulta(producto, variante, cantidad));
    contenedor.querySelectorAll('[data-whatsapp-pieza]').forEach((a) => {
      a.href = enlace;
      a.dataset.medirValor = variante.precio * cantidad;
    });
  }

  /** Compartir: el menú del celular (WhatsApp, Instagram…) o, en la compu, copiar el enlace. */
  async function compartirPieza(boton) {
    const url = urlCompleta(producto, variante);
    if (navigator.share) {
      try {
        await navigator.share({ title: `${producto.nombre} · Munay`, url });
        medirCompartido(producto, 'menu-del-celular');
      } catch {
        // La persona cerró el menú sin compartir
      }
      return;
    }
    const texto = boton.querySelector('span');
    try {
      await navigator.clipboard.writeText(url);
      texto.textContent = '¡Enlace copiado!';
      medirCompartido(producto, 'copiar-enlace');
    } catch {
      window.prompt('Copiá el enlace:', url);
      return;
    }
    clearTimeout(boton._volver);
    boton._volver = setTimeout(() => { texto.textContent = 'Compartir'; }, 2000);
  }

  const detenerRotacion = activarRotacionDeFotos(contenedor.querySelector('[data-similares]') ?? document.createElement('div'));

  return {
    titulo: `${producto.nombre} · Munay`,
    seccion: 'productos',
    limpiar: () => {
      control.abort();
      detenerRotacion();
      document.body.classList.remove('con-barra-producto');
    },
  };
}

/** "Productos similares" (nada si no hay otros en la categoría). */
function similaresHtml(tarjetas) {
  if (!tarjetas.length) return '';
  return `
    <section class="similares contenedor" aria-labelledby="titulo-similares" data-similares>
      <h2 id="titulo-similares" class="similares__titulo">Productos similares</h2>
      <div class="grilla">${tarjetas.map(tarjetaHtml).join('')}</div>
    </section>`;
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

  // Todas las fotos en fila; la siguiente se asoma a la derecha. En celular se
  // pasan deslizando; en la compu también con el trackpad o con las flechas de
  // abajo (fuera de la foto). Sin miniaturas.
  const carrusel = fotos.length > 1
    ? `<div class="galeria__carrusel" data-carrusel>
        ${fotos.map((foto, i) => `
          <button type="button" class="galeria__diapositiva" data-diapositiva="${i}" aria-label="Ver foto ${i + 1} más grande">
            ${i === 0
              ? `<img src="${esc(foto.urlMini ?? foto.url)}" alt="${esc(foto.alt)}" data-foto-principal />`
              : `<img src="${esc(foto.url)}" alt="${esc(foto.alt)}" loading="lazy" decoding="async" />`}
          </button>`).join('')}
      </div>
      <div class="galeria__pie">
        <p class="galeria__contador" data-contador aria-live="polite">1 / ${fotos.length}</p>
        <div class="galeria__flechas">
          <button type="button" class="galeria__flecha-pie" data-carrusel-ir="-1" aria-label="Foto anterior" disabled>${ICONOS.flechaIzquierda}</button>
          <button type="button" class="galeria__flecha-pie" data-carrusel-ir="1" aria-label="Foto siguiente">${ICONOS.flechaDerecha}</button>
        </div>
      </div>`
    : '';

  return `
    ${carrusel}
    <div class="galeria__principal" ${fotos.length > 1 ? 'tabindex="0" aria-label="Fotos del producto: usá las flechas para cambiar"' : ''}>
      <img src="${esc(fotos[0].urlMini ?? fotos[0].url)}" alt="${esc(fotos[0].alt)}" data-foto-principal title="Ver más grande" />
      ${controles}
    </div>
    ${miniaturas}`;
}

/** Botón principal: consultar esta pieza por WhatsApp (o sumarla a la lista, ver arriba). */
function botonWhatsappHtml(producto, variante, clases = 'boton boton--ancho', texto = null, cantidad = 1) {
  return `
    <a class="${clases}" href="${enlaceWhatsapp(mensajeConsulta(producto, variante, cantidad))}" target="_blank" rel="noopener" data-whatsapp-pieza
       data-medir-valor="${variante.precio * cantidad}">
      ${ICONOS.whatsapp}<span>${texto ?? (variante.enStock ? 'Consultar por WhatsApp' : 'Consultar disponibilidad')}</span>
    </a>`;
}

/** Con la compra encendida: agregar al carrito, o ir a verlo si la pieza ya está. */
function botonCarritoHtml(producto, variante, clases = 'boton boton--ancho', textos = ['Agregar al carrito', 'Ver mi carrito']) {
  return estaEnConsulta(producto, variante)
    ? `<a class="${clases}" href="${RUTA_LISTA}" data-ver-carrito>${ICONOS.bolsa}<span>${textos[1]}</span></a>`
    : `<button type="button" class="${clases}" data-agregar-consulta>${ICONOS.carrito}<span>${textos[0]}</span></button>`;
}

/** Barra fija abajo (celular), cuando los botones quedan fuera de la pantalla. */
function barraProductoHtml(producto, variante, cantidad) {
  return `
    <p class="barra-producto__precio">${formatearPrecio(variante.precio)}</p>
    ${PAGOS_ACTIVOS && variante.enStock
      ? botonCarritoHtml(producto, variante, 'boton barra-producto__boton', ['Agregar', 'Ver carrito'])
      : botonWhatsappHtml(producto, variante, 'boton barra-producto__boton', 'Consultar', cantidad)}`;
}

/** Hasta cuántas unidades se pueden pedir: las contadas en stock (si no se cuentan, 1). */
function maximoUnidades(variante) {
  return variante.enStock && variante.cantidad > 1 ? variante.cantidad : 1;
}

/** Selector de cantidad: solo si hay más de una unidad disponible. */
function cantidadHtml(variante, cantidad) {
  const maximo = maximoUnidades(variante);
  if (maximo <= 1) return '';
  return `
    <div class="cantidad">
      <p class="variantes__titulo" id="titulo-cantidad">Cantidad</p>
      <div class="cantidad__control" role="group" aria-labelledby="titulo-cantidad">
        <button type="button" class="cantidad__boton" data-cantidad-paso="-1" aria-label="Una menos" ${cantidad <= 1 ? 'disabled' : ''}>−</button>
        <output class="cantidad__valor" data-cantidad-valor aria-live="polite">${cantidad}</output>
        <button type="button" class="cantidad__boton" data-cantidad-paso="1" aria-label="Una más" ${cantidad >= maximo ? 'disabled' : ''}>+</button>
      </div>
    </div>`;
}

/**
 * Variantes agrupadas por nombre de color: las que se llaman igual (ej: dos
 * gorras "Verde" de distinto modelo) van en el mismo grupo.
 * @returns {Array<{ nombre: string, variantes: Object[] }>}
 */
function gruposDeColor(variantes) {
  const grupos = new Map();
  for (const v of variantes) {
    const clave = v.nombre.trim().toLowerCase();
    if (!grupos.has(clave)) grupos.set(clave, { nombre: v.nombre.trim(), variantes: [] });
    grupos.get(clave).variantes.push(v);
  }
  return [...grupos.values()];
}

/**
 * Debajo de los colores, si el color elegido tiene varios modelos: una
 * miniatura de cada uno (su primera foto propia; si no tiene, su número).
 */
function modelosHtml(producto, grupo, variante) {
  if (grupo.variantes.length < 2) return '';
  return `
    <p class="variantes__titulo variantes__titulo--modelo" aria-hidden="true">Modelo:</p>
    <div class="modelos" role="group" aria-label="Modelos en ${esc(grupo.nombre)}">
      ${grupo.variantes.map((v, i) => {
        const foto = producto.fotos.find((f) => f.varianteId === v.id);
        const etiqueta = `Modelo ${i + 1}${v.enStock ? '' : ' (sin stock)'}`;
        return `
          <button type="button" class="modelo${v.enStock ? '' : ' modelo--agotado'}"
                  data-variante="${esc(v.id)}" aria-pressed="${v.id === variante.id}" title="${etiqueta}" aria-label="${etiqueta}">
            ${foto ? `<img src="${esc(foto.urlMini ?? foto.url)}" alt="" loading="lazy" decoding="async" />` : `<span>${i + 1}</span>`}
          </button>`;
      }).join('')}
    </div>`;
}

/**
 * Selector de variantes. Si todas tienen color (ej: gorras), se eligen tocando
 * muestras de color redondas y arriba se lee el nombre de la elegida; los
 * colores repetidos van una sola vez, con sus modelos en miniaturas debajo.
 * Si no, botones con el nombre (con un puntito de color en las que lo tengan).
 */
function selectorVariantesHtml(producto, variante) {
  const sinStock = (v) => (v.enStock ? '' : '<span class="visualmente-oculto"> (sin stock)</span>');
  const conColores = producto.variantes.every((v) => v.color);

  if (conColores) {
    const grupos = gruposDeColor(producto.variantes);
    const elegido = grupos.find((g) => g.variantes.includes(variante));
    return `
      <fieldset class="variantes">
        <legend class="variantes__titulo">
          ${esc(producto.etiquetaVariante)}: <span class="variantes__elegida">${esc(elegido.nombre)}</span>
        </legend>
        <div class="variantes__opciones variantes__opciones--colores">
          ${grupos.map((g) => {
            // Al tocar un color se elige su primer modelo con stock
            const destino = g === elegido ? variante : (g.variantes.find((v) => v.enStock) ?? g.variantes[0]);
            const hayStock = g.variantes.some((v) => v.enStock);
            return `
            <button type="button" class="muestra-color${hayStock ? '' : ' muestra-color--agotada'}"
                    data-variante="${esc(destino.id)}" aria-pressed="${g === elegido}"
                    title="${esc(g.nombre)}${hayStock ? '' : ' (sin stock)'}" style="--muestra: ${esc(g.variantes[0].color)}">
              <span class="visualmente-oculto">${esc(g.nombre)}</span>${hayStock ? '' : sinStock(destino)}
            </button>`;
          }).join('')}
        </div>
        ${modelosHtml(producto, elegido, variante)}
      </fieldset>`;
  }

  return `
    <fieldset class="variantes">
      <legend class="variantes__titulo">${esc(producto.etiquetaVariante)}</legend>
      <div class="variantes__opciones">
        ${producto.variantes.map((v) => `
          <button type="button" class="chip${v.enStock ? '' : ' chip--agotado'}"
                  data-variante="${esc(v.id)}" aria-pressed="${v.id === variante.id}">
            ${v.color ? `<span class="chip__color" style="--muestra: ${esc(v.color)}" aria-hidden="true"></span>` : ''}
            ${esc(v.nombre)}${sinStock(v)}
          </button>`).join('')}
      </div>
    </fieldset>`;
}

function infoHtml(producto, variante, cantidad = 1) {
  const parrafos = textoEnriquecidoHtml(producto.descripcion);

  const selector = producto.variantes.length > 1 ? selectorVariantesHtml(producto, variante) : '';

  const enLista = estaEnConsulta(producto, variante);

  return `
    <h1 class="detalle__nombre">${esc(producto.nombre)}</h1>
    <div class="detalle__precio-fila">
      <p class="detalle__precio">${formatearPrecio(variante.precio)}</p>
      <button type="button" class="detalle__compartir" data-compartir>
        ${ICONOS.compartir}<span>Compartir</span>
      </button>
    </div>
    ${PAGOS_ACTIVOS ? '<div data-cuotas></div>' : ''}
    ${variante.enStock
      ? '' // Disponible se sobreentiende: solo se avisa cuando no hay stock
      : '<p class="detalle__stock detalle__stock--agotado"><span class="etiqueta etiqueta--en-linea">Sin stock</span></p>'}

    ${selector}
    ${cantidadHtml(variante, cantidad)}

    <div class="detalle__acciones${PAGOS_ACTIVOS ? ' detalle__acciones--uno' : ''}" data-acciones>
      ${PAGOS_ACTIVOS ? (variante.enStock
        ? botonCarritoHtml(producto, variante)
        : botonWhatsappHtml(producto, variante, 'boton boton--ancho', 'Consultar disponibilidad', cantidad)) : `
      ${enLista
        ? '<a class="boton boton--ancho" href="#/consulta">Ver mi consulta</a>'
        : `<button type="button" class="boton boton--ancho" data-agregar-consulta>
             ${ICONOS.carrito}<span>Agregar a mi consulta</span>
           </button>`}
      ${botonWhatsappHtml(producto, variante, 'boton boton--contorno boton--ancho',
        variante.enStock ? 'Consultar por WhatsApp' : 'Consultar disponibilidad', cantidad)}`}
    </div>

    <div class="detalle__descripcion texto-enriquecido">${parrafos}</div>

  `;
}

/**
 * Pone una foto en la foto grande del detalle sin dejar el hueco vacío:
 * primero la miniatura (ya bajada en el catálogo, aparece al instante) y,
 * cuando la grande terminó de bajar, la reemplaza.
 */
/** La foto principal que se ve: la del carrusel (celular) o la grande (compu). */
export function fotoPrincipalVisible(raiz = document) {
  return [...raiz.querySelectorAll('[data-foto-principal]')].find((img) => img.getClientRects().length) ?? null;
}

function ponerFoto(img, foto) {
  img.alt = foto.alt;
  img.dataset.grande = foto.url;
  const grande = new Image();
  grande.src = foto.url;
  if (!foto.urlMini || grande.complete) {
    img.src = foto.url;
    return;
  }
  img.src = foto.urlMini;
  const cambiar = () => {
    if (img.dataset.grande === foto.url) img.src = foto.url;
  };
  grande.decode().then(cambiar, cambiar);
}
