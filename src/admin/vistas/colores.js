/**
 * Sección Colores. Ruta: #/colores
 *
 * Permite cambiar:
 *  - Colores: fondo de la página, encabezado (barra del logo y el menú) y
 *    letra. Cada uno se elige con el selector, escribiendo el código
 *    (#rrggbb) o con la paleta. La letra del encabezado se ajusta sola.
 *  - Tipografía de títulos y texto (la del logo "munay." no cambia).
 *  - Fondo de cada sección de la página de inicio (Colección, Sobre Munay,
 *    pie, etc.). Sin elegir, cada una queda como siempre.
 *  - Paleta: además de los colores de marca, con "+" se agrega el color
 *    elegido y queda guardado para siempre (se quita con la ×).
 *
 * Colores y tipografía se ven en la vista previa y se aplican al tocar
 * "Guardar". La paleta se guarda en el momento.
 */

import { mostrarAviso } from '../componentes/avisos.js';
import {
  COLORES_MARCA,
  PALETA_MARCA,
  SECCIONES_FONDO,
  TIPOGRAFIAS,
  aplicarColores,
  esColorValido,
  fondoLegible,
  fondoPorDefecto,
  normalizarColores,
  recordarColores,
  textoSobre,
  urlTipografia,
} from '../../js/servicios/apariencia.js';
import { esc } from '../../js/utilidades/html.js';

const CAMPOS = [
  { id: 'colorFondo', nombre: 'Fondo de la página', ayuda: 'El color detrás de los productos y las secciones.' },
  { id: 'colorEncabezado', nombre: 'Encabezado', ayuda: 'La barra con el logo y el menú.' },
  {
    id: 'colorEncabezadoTexto',
    nombre: 'Letra del encabezado',
    ayuda: 'El logo, el menú y el buscador. "Automática" la pone beige o chocolate, la que mejor se lea.',
    restablecer: 'Automática',
  },
  { id: 'colorTexto', nombre: 'Letra', ayuda: 'El color de los títulos y el texto de la web.' },
];

/** Todo lo que se guarda con "Guardar" (la paleta se guarda aparte). */
const VALORES = [...CAMPOS.map((c) => c.id), 'tipografia'];

/** @param {{ contenedor: HTMLElement, repositorio: Object }} contexto */
export async function vistaColores({ contenedor, repositorio }) {
  contenedor.innerHTML = '<p class="cargando" role="status">Cargando…</p>';

  let guardados;
  let paleta;
  try {
    [guardados, paleta] = await Promise.all([repositorio.obtenerColores(), repositorio.obtenerPaleta()]);
  } catch (error) {
    contenedor.innerHTML = `<p class="vacio">No se pudieron cargar los colores: ${esc(error.message)}</p>`;
    return {};
  }

  let colores = { ...guardados };
  let guardando = false;
  const modificado = () =>
    VALORES.some((id) => colores[id] !== guardados[id]) ||
    JSON.stringify(colores.fondosSecciones) !== JSON.stringify(guardados.fondosSecciones);

  // Para mostrar cada opción de tipografía con su propia letra.
  const enlaceFuentes = document.createElement('link');
  enlaceFuentes.rel = 'stylesheet';
  enlaceFuentes.href = `https://fonts.googleapis.com/css2?${TIPOGRAFIAS.map((t) => new URL(urlTipografia(t.nombre)).search.slice(1).split('&')[0]).join('&')}&display=swap`;
  document.head.append(enlaceFuentes);

  contenedor.innerHTML = `
    <form class="editor" novalidate>
      <div class="admin-titulo">
        <h1>Colores</h1>
      </div>
      <p class="panel__ayuda portada-ayuda">
        Elegí el color con el selector, escribí el código (ej: <code>#e4ccbf</code>) o tocá uno de la
        paleta. Con <strong>+</strong> el color elegido queda guardado en la paleta. "Color de marca"
        vuelve al original.
      </p>

      <div class="colores">
        <div class="panel colores__campos">
          ${CAMPOS.map((campo) => campoHtml(campo, colores[campo.id] ?? '')).join('')}

          <div class="color-campo">
            <label class="campo__etiqueta" for="tipografia">Tipografía</label>
            <p class="campo__ayuda">Para títulos y texto. El logo "munay." mantiene su letra.</p>
            <div class="color-campo__fila">
              <select class="campo__control tipografia-selector" id="tipografia" data-tipografia>
                ${TIPOGRAFIAS.map((t) => `
                  <option value="${esc(t.nombre)}" style="font-family: '${esc(t.nombre)}'" ${t.nombre === colores.tipografia ? 'selected' : ''}>
                    ${esc(t.nombre)}${t.nombre === COLORES_MARCA.tipografia ? ' (la de siempre)' : ''}
                  </option>`).join('')}
              </select>
              <button type="button" class="boton-texto" data-restablecer="tipografia">Tipografía de marca</button>
            </div>
          </div>

          <div class="color-campo">
            <p class="campo__etiqueta">Fondo de cada sección</p>
            <p class="campo__ayuda">
              Secciones de la página de inicio. "Por defecto" deja el fondo de siempre. Si la letra no
              se lee sobre el color elegido, en esa sección se pone beige o chocolate sola.
            </p>
            ${SECCIONES_FONDO.map(fondoSeccionHtml).join('')}
          </div>
        </div>

        <figure class="colores__previa">
          <figcaption class="campo__etiqueta">Vista previa</figcaption>
          <div class="previa-colores" data-previa aria-hidden="true">
            <div class="previa-colores__encabezado">
              <span class="previa-colores__logo">munay.</span>
              <span class="previa-colores__menu">Inicio · Productos</span>
            </div>
            <div class="previa-colores__cuerpo">
              <p class="previa-colores__titulo">Colección</p>
              <div class="previa-colores__grilla">
                ${Array.from({ length: 3 }, () => `
                  <div class="previa-colores__tarjeta">
                    <span class="previa-colores__foto"></span>
                    <span>Collar</span>
                    <small>$ 25.000</small>
                  </div>`).join('')}
              </div>
            </div>
            <p class="previa-colores__seccion">Sobre Munay</p>
            <p class="previa-colores__pie">munay.</p>
          </div>
        </figure>
      </div>

      <div class="editor__barra">
        <button type="button" class="boton boton--contorno" data-descartar>Descartar</button>
        <button type="submit" class="boton">Guardar</button>
      </div>
    </form>`;

  const formulario = contenedor.querySelector('form');
  const previa = formulario.querySelector('[data-previa]');
  const botonGuardar = formulario.querySelector('[type="submit"]');

  /** Refleja `colores` y la paleta en los controles, avisos y vista previa. */
  function pintar({ salvo } = {}) {
    for (const { id } of CAMPOS) {
      const valor = valorMostrado(id);
      formulario.querySelector(`[data-selector="${id}"]`).value = valor;
      const codigo = formulario.querySelector(`[data-codigo="${id}"]`);
      if (codigo !== salvo) codigo.value = valor;
      codigo.removeAttribute('aria-invalid');
      formulario.querySelector(`[data-paleta="${id}"]`).innerHTML = paletaHtml(id, valor, paleta);
    }
    formulario.querySelector('[data-tipografia]').value = colores.tipografia;

    for (const { id } of SECCIONES_FONDO) {
      const elegido = colores.fondosSecciones[id];
      const valor = elegido ?? fondoPorDefecto(id, colores);
      formulario.querySelector(`[data-fondo-selector="${id}"]`).value = valor;
      const codigo = formulario.querySelector(`[data-fondo-codigo="${id}"]`);
      if (codigo !== salvo) codigo.value = valor;
      codigo.removeAttribute('aria-invalid');
      formulario.querySelector(`[data-fondo-estado="${id}"]`).textContent = elegido ? '' : 'Por defecto';
    }

    formulario.querySelector('[data-aviso="colorTexto"]').textContent = fondoLegible(colores.colorFondo, colores.colorTexto)
      ? ''
      : 'Ojo: con este fondo y esta letra el texto puede costar leerse.';
    formulario.querySelector('[data-aviso="colorEncabezado"]').textContent = colores.colorEncabezadoTexto
      ? ''
      : `La letra del encabezado se pone ${textoSobre(colores.colorEncabezado) === '#e4ccbf' ? 'beige' : 'chocolate'} sola, para que se lea.`;
    formulario.querySelector('[data-aviso="colorEncabezadoTexto"]').textContent =
      !colores.colorEncabezadoTexto
        ? 'Automática.'
        : fondoLegible(colores.colorEncabezado, colores.colorEncabezadoTexto)
          ? ''
          : 'Ojo: con este encabezado y esta letra el menú puede costar leerse.';
    aplicarColores(colores, previa);
  }

  /** Fondo de una sección; null = el de siempre. */
  function elegirFondo(seccion, valor) {
    const fondos = { ...colores.fondosSecciones };
    if (valor) fondos[seccion] = valor;
    else delete fondos[seccion];
    colores = { ...colores, fondosSecciones: fondos };
  }

  /** Color que se muestra en un campo (la letra del encabezado puede ser automática). */
  function valorMostrado(id) {
    if (id === 'colorEncabezadoTexto') return colores[id] ?? textoSobre(colores.colorEncabezado);
    return colores[id];
  }

  function elegir(id, valor) {
    colores = { ...colores, [id]: id === 'tipografia' ? valor : (valor?.toLowerCase() ?? null) };
  }

  /** Guarda la paleta propia en el momento (no depende del botón Guardar). */
  async function cambiarPaleta(nueva, mensaje) {
    const anterior = paleta;
    paleta = nueva;
    pintar();
    try {
      await repositorio.guardarPaleta(paleta);
      mostrarAviso(mensaje);
    } catch (error) {
      paleta = anterior;
      pintar();
      mostrarAviso(error.message, 'error');
    }
  }

  async function guardar() {
    if (guardando) return;
    guardando = true;
    botonGuardar.disabled = true;
    botonGuardar.textContent = 'Guardando…';
    try {
      await repositorio.guardarColores(colores);
      guardados = normalizarColores(colores);
      // El panel usa la misma apariencia que la web: se aplica en el momento.
      aplicarColores(guardados);
      recordarColores(guardados);
      mostrarAviso('Cambios guardados. Ya se ven en el panel; en la web, al recargarla.');
    } catch (error) {
      mostrarAviso(error.message, 'error');
    } finally {
      guardando = false;
      botonGuardar.disabled = false;
      botonGuardar.textContent = 'Guardar';
    }
  }

  /* ----- Eventos ----- */

  const control = new AbortController();
  const { signal } = control;

  formulario.addEventListener('input', (e) => {
    const { selector, codigo } = e.target.dataset;
    if (selector) {
      elegir(selector, e.target.value);
      pintar();
    } else if (codigo) {
      // Se acepta con o sin "#" mientras se escribe; solo se aplica si es válido.
      const valor = e.target.value.trim().replace(/^#?/, '#');
      const valido = esColorValido(valor);
      e.target.toggleAttribute('aria-invalid', !valido);
      if (valido) {
        elegir(codigo, valor);
        pintar({ salvo: e.target });
      }
    } else if ('tipografia' in e.target.dataset) {
      elegir('tipografia', e.target.value);
      pintar();
    } else if (e.target.dataset.fondoSelector) {
      elegirFondo(e.target.dataset.fondoSelector, e.target.value.toLowerCase());
      pintar();
    } else if (e.target.dataset.fondoCodigo) {
      const valor = e.target.value.trim().replace(/^#?/, '#').toLowerCase();
      const valido = esColorValido(valor);
      e.target.toggleAttribute('aria-invalid', !valido);
      if (valido) {
        elegirFondo(e.target.dataset.fondoCodigo, valor);
        pintar({ salvo: e.target });
      }
    }
  }, { signal });

  // Al salir del campo de código, si quedó incompleto vuelve al último válido.
  formulario.addEventListener('focusout', (e) => {
    if (e.target.dataset.codigo || e.target.dataset.fondoCodigo) pintar();
  }, { signal });

  formulario.addEventListener('click', (e) => {
    const porDefecto = e.target.closest('[data-fondo-defecto]');
    if (porDefecto) {
      elegirFondo(porDefecto.dataset.fondoDefecto, null);
      return pintar();
    }

    const boton = e.target.closest('[data-elegir], [data-agregar], [data-quitar], [data-restablecer], [data-descartar]');
    if (!boton) return;
    const { elegir: campo, agregar, quitar, restablecer } = boton.dataset;

    if (agregar) {
      const valor = valorMostrado(agregar);
      if (PALETA_MARCA.some((c) => c.valor === valor) || paleta.includes(valor)) {
        return mostrarAviso('Ese color ya está en la paleta.');
      }
      return cambiarPaleta([...paleta, valor], `${valor} agregado a la paleta.`);
    }
    if (quitar) return cambiarPaleta(paleta.filter((c) => c !== quitar), `${quitar} quitado de la paleta.`);

    if (campo) elegir(campo, boton.dataset.valor);
    else if (restablecer) elegir(restablecer, COLORES_MARCA[restablecer]);
    else colores = { ...guardados };
    pintar();
  }, { signal });

  formulario.addEventListener('submit', (e) => {
    e.preventDefault();
    guardar();
  }, { signal });

  window.addEventListener('beforeunload', (e) => {
    if (modificado()) e.preventDefault();
  }, { signal });

  pintar();

  return {
    puedeSalir: () => !modificado() || confirm('Tenés cambios de colores sin guardar. ¿Salir igual?'),
    limpiar: () => {
      control.abort();
      enlaceFuentes.remove();
    },
  };
}

/* -------------------------------------------------------------------------- */
/* HTML                                                                       */
/* -------------------------------------------------------------------------- */

function campoHtml({ id, nombre, ayuda, restablecer = 'Color de marca' }, valor) {
  return `
    <fieldset class="color-campo">
      <legend class="campo__etiqueta">${nombre}</legend>
      <p class="campo__ayuda">${ayuda}</p>
      <div class="color-campo__fila">
        <input type="color" class="color-campo__selector" data-selector="${id}" value="${esc(valor)}"
               aria-label="${nombre}: elegir color" />
        <input class="campo__control color-campo__codigo" data-codigo="${id}" value="${esc(valor)}"
               maxlength="7" spellcheck="false" autocomplete="off" aria-label="${nombre}: código del color" />
        <button type="button" class="boton-texto" data-restablecer="${id}">${restablecer}</button>
      </div>
      <div class="paleta" role="group" aria-label="Paleta" data-paleta="${id}"></div>
      <p class="color-campo__aviso" data-aviso="${id}" role="status"></p>
    </fieldset>`;
}

/** Fila de "Fondo de cada sección": selector, código y "Por defecto". */
function fondoSeccionHtml({ id, nombre }) {
  return `
    <div class="fondo-seccion">
      <span class="fondo-seccion__nombre">${esc(nombre)} <small data-fondo-estado="${id}"></small></span>
      <div class="color-campo__fila">
        <input type="color" class="color-campo__selector" data-fondo-selector="${id}" aria-label="Fondo de ${esc(nombre)}" />
        <input class="campo__control color-campo__codigo" data-fondo-codigo="${id}" maxlength="7"
               spellcheck="false" autocomplete="off" aria-label="Código del fondo de ${esc(nombre)}" />
        <button type="button" class="boton-texto" data-fondo-defecto="${id}">Por defecto</button>
      </div>
    </div>`;
}

/** Paleta de un campo: colores de marca, los propios (con ×) y el botón "+". */
function paletaHtml(id, valor, paleta) {
  const muestra = (color, nombre) => `
    <button type="button" class="paleta__color" data-elegir="${id}" data-valor="${color}"
            style="background: ${color}" title="${esc(nombre)} (${color})"
            aria-label="${esc(nombre)}" aria-pressed="${color === valor}"></button>`;

  return [
    ...PALETA_MARCA.map((c) => muestra(c.valor, c.nombre)),
    ...paleta.map((color) => `
      <span class="paleta__propio">
        ${muestra(color, `Color guardado ${color}`)}
        <button type="button" class="paleta__quitar" data-quitar="${color}" aria-label="Quitar ${color} de la paleta"
                title="Quitar de la paleta">×</button>
      </span>`),
    `<button type="button" class="paleta__agregar" data-agregar="${id}" title="Agregar ${esc(valor)} a la paleta"
             aria-label="Agregar el color elegido a la paleta">+</button>`,
  ].join('');
}
