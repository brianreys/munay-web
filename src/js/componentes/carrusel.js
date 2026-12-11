/**
 * Carrusel de portada con transición de fundido.
 *
 * - Avanza solo cada `intervalo` ms, salvo que el usuario prefiera menos
 *   movimiento o tenga el foco dentro (teclado).
 * - Sin flechas: se pasa deslizando (dedo en el celular; arrastrando con el
 *   mouse o deslizando con el trackpad en la compu) y con el teclado.
 * - Las diapositivas ocultas llevan `inert` para que no reciban foco.
 * - Cada diapositiva puede tener una foto horizontal (escritorio) y otra
 *   vertical (celular). Título, subtítulo y botón son opcionales.
 */

import { esc, prefiereMenosMovimiento } from '../utilidades/html.js';
const DISTANCIA_MINIMA_DESLIZAR = 40; // px
const PAUSA_TRACKPAD = 700; // ms: un gesto del trackpad pasa una sola foto

/**
 * Formato de las fotos de portada. El recortador del panel usa estos mismos
 * valores, y `.carrusel` en componentes.css tiene las mismas proporciones.
 */
export const FORMATO_PORTADA = {
  escritorio: { ancho: 1920, alto: 840 }, // 16:7, horizontal
  movil: { ancho: 1080, alto: 1350 }, // 4:5, vertical
  anchoMaximoMovil: 680, // px: hasta este ancho de pantalla se usa la foto vertical
};

/**
 * @param {HTMLElement} raiz  Contenedor vacío donde se dibuja el carrusel.
 * @param {Array<{url, titulo, subtitulo, enlace, textoBoton}>} diapositivas
 * @param {{ intervalo?: number }} [opciones]
 * @returns {() => void} Función para detener el carrusel al salir de la página.
 */
export function crearCarrusel(raiz, diapositivas, { intervalo = 6000 } = {}) {
  if (!diapositivas.length) {
    raiz.hidden = true;
    return () => {};
  }

  const total = diapositivas.length;
  raiz.setAttribute('aria-roledescription', 'carrusel');
  raiz.innerHTML = `
    <div class="carrusel__pista">
      ${diapositivas.map((d, i) => diapositivaHtml(d, i, total)).join('')}
    </div>
  `;
  if (total > 1) raiz.classList.add('carrusel--deslizable');

  const elementos = [...raiz.querySelectorAll('.carrusel__diapositiva')];
  let actual = 0;
  let temporizador = null;

  function irA(indice) {
    actual = (indice + total) % total;
    elementos.forEach((el, i) => {
      const activa = i === actual;
      el.classList.toggle('es-activa', activa);
      el.inert = !activa;
    });
  }

  function iniciar() {
    if (total < 2 || prefiereMenosMovimiento()) return;
    detener();
    temporizador = setInterval(() => irA(actual + 1), intervalo);
  }

  function detener() {
    clearInterval(temporizador);
    temporizador = null;
  }

  // Controles
  const control = new AbortController();
  const { signal } = control;

  // Al pasar a mano, el tiempo para la próxima vuelve a empezar
  const pasarAMano = (paso) => {
    irA(actual + paso);
    if (temporizador) iniciar();
  };

  raiz.addEventListener('keydown', (evento) => {
    if (evento.key === 'ArrowLeft') pasarAMano(-1);
    if (evento.key === 'ArrowRight') pasarAMano(1);
  }, { signal });

  // Pausa mientras se maneja con el teclado
  raiz.addEventListener('focusin', detener, { signal });
  raiz.addEventListener('focusout', iniciar, { signal });

  // Deslizar con el dedo
  let inicioX = null;
  raiz.addEventListener('touchstart', (e) => { inicioX = e.touches[0].clientX; }, { signal, passive: true });
  raiz.addEventListener('touchend', (e) => {
    if (inicioX === null) return;
    const diferencia = e.changedTouches[0].clientX - inicioX;
    if (Math.abs(diferencia) > DISTANCIA_MINIMA_DESLIZAR) pasarAMano(diferencia < 0 ? 1 : -1);
    inicioX = null;
  }, { signal });

  // Arrastrar con el mouse (compu). Si se arrastró, el clic que sigue no abre
  // el botón de la diapositiva.
  let inicioMouse = null;
  let arrastro = false;
  raiz.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    inicioMouse = e.clientX;
    arrastro = false;
  }, { signal });
  window.addEventListener('pointerup', (e) => {
    if (inicioMouse === null) return;
    const diferencia = e.clientX - inicioMouse;
    inicioMouse = null;
    if (Math.abs(diferencia) > DISTANCIA_MINIMA_DESLIZAR) {
      arrastro = true;
      pasarAMano(diferencia < 0 ? 1 : -1);
    }
  }, { signal });
  raiz.addEventListener('click', (e) => {
    if (!arrastro) return;
    arrastro = false;
    e.preventDefault();
    e.stopPropagation();
  }, { signal, capture: true });

  // Deslizar con dos dedos en el trackpad (compu): una foto por gesto
  let acumulado = 0;
  let bloqueadoHasta = 0;
  raiz.addEventListener('wheel', (e) => {
    if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return; // scroll vertical: la página sigue bajando
    e.preventDefault();
    const ahora = performance.now();
    if (ahora < bloqueadoHasta) return;
    acumulado += e.deltaX;
    if (Math.abs(acumulado) > DISTANCIA_MINIMA_DESLIZAR) {
      pasarAMano(acumulado > 0 ? 1 : -1);
      acumulado = 0;
      bloqueadoHasta = ahora + PAUSA_TRACKPAD;
    }
  }, { signal, passive: false });

  irA(0);
  iniciar();

  return () => {
    detener();
    control.abort();
  };
}

function diapositivaHtml(diapositiva, indice, total) {
  // La primera imagen se carga con prioridad: es lo primero que se ve.
  const carga = indice === 0 ? 'fetchpriority="high"' : 'loading="lazy"';
  const texto = textoPortadaHtml(diapositiva);
  return `
    <div class="carrusel__diapositiva${texto ? ' carrusel__diapositiva--con-texto' : ''}" role="group"
         aria-roledescription="diapositiva" aria-label="${indice + 1} de ${total}">
      ${imagenPortadaHtml(diapositiva, carga)}
      ${texto}
    </div>`;
}

/**
 * Foto de una diapositiva: en celular usa la versión vertical si existe.
 * Exportada para la vista previa del panel.
 */
export function imagenPortadaHtml(diapositiva, atributos = '') {
  const movil = diapositiva.urlMovil
    ? `<source media="(max-width: ${FORMATO_PORTADA.anchoMaximoMovil}px)" srcset="${esc(diapositiva.urlMovil)}" />`
    : '';
  return `
    <picture>
      ${movil}
      <img class="carrusel__imagen" src="${esc(diapositiva.url)}" alt="" ${atributos} decoding="async" />
    </picture>`;
}

/**
 * Título, subtítulo y botón (todos opcionales). Sin ninguno, no se dibuja nada.
 * Exportada para la vista previa del panel.
 */
export function textoPortadaHtml(diapositiva) {
  const { titulo, subtitulo, enlace, textoBoton } = diapositiva;
  if (!titulo && !subtitulo && !enlace) return '';
  const { variables, botonPropio } = estiloDePortada(diapositiva);
  return `
    <div class="carrusel__texto"${variables ? ` style="${variables}"` : ''}>
      ${titulo ? `<h2 class="carrusel__titulo">${esc(titulo)}</h2>` : ''}
      ${subtitulo ? `<p class="carrusel__subtitulo">${esc(subtitulo)}</p>` : ''}
      ${enlace
        ? `<a class="boton ${botonPropio ? 'boton--portada' : 'boton--claro'}" href="${esc(enlace)}">${esc(textoBoton || 'Ver colección')}</a>`
        : ''}
    </div>`;
}

const esHex = (valor) => /^#[0-9a-f]{6}$/i.test(valor ?? '');

/**
 * Estilo elegido en el panel para una diapositiva, como variables CSS:
 *  - Letra: color de título, subtítulo y texto del botón (si no, el beige del CSS).
 *  - Botón: con letra o fondo elegidos, el botón usa la letra y de fondo ese
 *    mismo color más tenue (o el color elegido); se intensifica al pasar el
 *    puntero y al hacer clic. Sin nada elegido queda el botón beige de siempre.
 *  - Efecto: sombra o borde de la letra, del color elegido.
 */
function estiloDePortada({ colorTexto, estilo }) {
  const letra = esHex(colorTexto) ? colorTexto : null;
  const fondo = esHex(estilo?.botonFondo) ? estilo.botonFondo : null;
  const colorEfecto = esHex(estilo?.efectoColor) ? estilo.efectoColor : '#63382c';
  const variables = [];

  if (letra) variables.push(`color: ${letra}`);

  if (estilo?.efecto === 'sombra') {
    variables.push(`--portada-efecto: 0 2px 10px ${colorEfecto}`);
  } else if (estilo?.efecto === 'borde') {
    // Contorno de 1px hecho con sombras en las 8 direcciones (funciona en todos los navegadores).
    const contorno = ['-1px -1px', '1px -1px', '-1px 1px', '1px 1px', '0 -1px', '0 1px', '-1px 0', '1px 0']
      .map((posicion) => `${posicion} 0 ${colorEfecto}`)
      .join(', ');
    variables.push(`--portada-efecto: ${contorno}`);
  }

  const botonPropio = Boolean(letra || fondo);
  if (botonPropio) {
    const base = letra ?? '#e4ccbf';
    variables.push(`--boton-letra: ${base}`);
    if (fondo) {
      variables.push(
        `--boton-borde: ${fondo}`,
        `--boton-fondo: ${fondo}`,
        `--boton-fondo-hover: color-mix(in srgb, ${fondo} 85%, #000)`,
        `--boton-fondo-activo: color-mix(in srgb, ${fondo} 72%, #000)`,
      );
    } else {
      variables.push(
        `--boton-borde: ${base}`,
        `--boton-fondo: color-mix(in srgb, ${base} 18%, transparent)`,
        `--boton-fondo-hover: color-mix(in srgb, ${base} 32%, transparent)`,
        `--boton-fondo-activo: color-mix(in srgb, ${base} 45%, transparent)`,
      );
    }
  }

  return { variables: variables.join('; '), botonPropio };
}
