/**
 * Sección Portada: diapositivas del carrusel de la página de inicio.
 * Ruta: #/portada
 *
 * Cada diapositiva tiene dos fotos recortadas a medida:
 *   - Escritorio: horizontal (16:7).
 *   - Celular: vertical (4:5). Puede salir de la misma foto o de otra.
 * Se guarda también la foto original y cómo se encuadró (migración 07), así
 * "Editar encuadre" deja volver a moverla o hacerle zoom cuantas veces se
 * quiera, sin subirla de nuevo.
 * Título, subtítulo y botón son opcionales, y una vista previa muestra cómo
 * queda mientras se escribe. El color de la letra se elige con la paleta, el
 * selector, el código o "Tomar de la foto" (un cuentagotas sobre la vista previa).
 * El botón usa ese color de letra, con fondo del mismo color más tenue u otro
 * color, y la letra puede llevar sombra o borde.
 *
 * Igual que el editor de productos, trabaja sobre un "borrador" y nada se
 * guarda hasta tocar "Guardar". Sin diapositivas activas, la web muestra las
 * predeterminadas (src/datos/portada-predeterminada.js).
 */

import { mostrarAviso } from '../componentes/avisos.js';
import { recortarImagen } from '../componentes/recortador.js';
import { optimizarImagen } from '../utilidades/imagenes.js';
import { destinosDeEnlace } from '../utilidades/destinos.js';
import { COLORES_MARCA, PALETA_MARCA, esColorValido } from '../../js/servicios/apariencia.js';
import { FORMATO_PORTADA, imagenPortadaHtml, textoPortadaHtml } from '../../js/componentes/carrusel.js';
import { esc } from '../../js/utilidades/html.js';

/** Textos de cada paso del recorte. */
const RECORTE = {
  escritorio: {
    ...FORMATO_PORTADA.escritorio,
    titulo: 'Versión escritorio (horizontal)',
    ayuda: 'Así se ve en computadoras y tablets.',
  },
  movil: {
    ...FORMATO_PORTADA.movil,
    titulo: 'Versión celular (vertical)',
    ayuda: 'Así se ve en celulares. Podés recortar la misma foto o elegir otra.',
  },
};

/** Lado más largo de la foto original que se guarda para volver a encuadrar (px). */
const LADO_ORIGINAL = 3000;

/** Campos de la foto original de cada formato, en el borrador. */
const ORIGINAL = {
  escritorio: { archivo: 'archivoOriginal', url: 'urlOriginal', ruta: 'rutaOriginal' },
  movil: { archivo: 'archivoOriginalMovil', url: 'urlOriginalMovil', ruta: 'rutaOriginalMovil' },
};

/** Color de letra de la portada si no se elige otro (el beige de marca). */
const COLOR_LETRA_MARCA = COLORES_MARCA.colorFondo;

/** Colores con los que arrancan "Otro color" del botón y el efecto de la letra. */
const COLOR_BOTON_INICIAL = '#93341d';
const COLOR_EFECTO_INICIAL = '#63382c';

/** Tamaño "real" con el que se dibuja cada vista previa antes de achicarla. */
const LIENZO_PREVIA = {
  escritorio: { ancho: 1280, alto: 560 },
  movil: { ancho: 375, alto: 469 },
};

/** @param {{ contenedor: HTMLElement, repositorio: Object }} contexto */
export async function vistaPortada({ contenedor, repositorio }) {
  contenedor.innerHTML = '<p class="cargando" role="status">Cargando…</p>';

  let original;
  let categorias;
  let paleta; // colores propios guardados con "+" (compartidos con la pestaña Colores)
  try {
    [original, categorias, paleta] = await Promise.all([
      repositorio.listarPortada(),
      repositorio.listarCategorias(),
      repositorio.obtenerPaleta(),
    ]);
  } catch (error) {
    contenedor.innerHTML = `<p class="vacio">No se pudo cargar la portada: ${esc(error.message)}</p>`;
    return {};
  }

  let borrador = structuredClone(original);
  const destinos = destinosDeEnlace(categorias, 'Sin botón');
  const urlsTemporales = []; // vistas previas de fotos nuevas (se liberan al salir)
  let modificado = false;
  let guardando = false;
  let cuentagotas = null; // índice de la diapositiva que está tomando un color de su foto

  contenedor.innerHTML = `
    <form class="editor" novalidate>
      <div class="admin-titulo">
        <h1>Portada</h1>
      </div>
      <p class="panel__ayuda portada-ayuda">
        Las diapositivas del carrusel de la página de inicio, en el orden en que se muestran.
        Al agregar una foto vas a recortarla dos veces: horizontal para computadoras y
        vertical para celulares. Después podés volver a moverla o hacerle zoom con "Editar encuadre".
      </p>

      <div class="editor__errores" role="alert" tabindex="-1" hidden data-errores></div>

      <ul class="diapositivas-editor" data-diapositivas></ul>

      <label class="boton boton--contorno boton--chico subir-fotos">
        <input type="file" accept="image/*" class="visualmente-oculto" data-subir />
        + Agregar diapositiva
      </label>

      <div class="editor__barra">
        <button type="button" class="boton boton--contorno" data-accion="descartar">Descartar</button>
        <button type="submit" class="boton">Guardar</button>
      </div>
    </form>`;

  const formulario = contenedor.querySelector('form');
  const lista = formulario.querySelector('[data-diapositivas]');
  const entradaFotos = formulario.querySelector('[data-subir]');
  const cajaErrores = formulario.querySelector('[data-errores]');
  const botonGuardar = formulario.querySelector('[type="submit"]');

  // Las vistas previas se dibujan en tamaño real y se achican al ancho disponible.
  const observadorPrevias = new ResizeObserver((entradas) => {
    for (const { target } of entradas) {
      const { ancho } = LIENZO_PREVIA[target.dataset.previa];
      target.style.setProperty('--escala', target.clientWidth / ancho);
    }
  });

  function pintar() {
    observadorPrevias.disconnect();
    lista.innerHTML = borrador.length
      ? borrador.map((d, i) => diapositivaHtml(d, i, borrador.length, destinos, paleta)).join('')
      : `<li class="fotos-editor__vacio">
           Todavía no hay diapositivas: la web muestra las de ejemplo.
           Agregá la primera con el botón de abajo.
         </li>`;
    lista.querySelectorAll('[data-previa]').forEach((marco) => observadorPrevias.observe(marco));
  }

  /** Actualiza solo las vistas previas de una diapositiva (sin tocar los campos). */
  function pintarPrevias(indice) {
    const tarjeta = lista.querySelector(`[data-indice="${indice}"]`);
    tarjeta.querySelectorAll('[data-previa]').forEach((marco) => {
      marco.querySelector('.previa__lienzo').innerHTML = previaContenidoHtml(borrador[indice], marco.dataset.previa);
    });
  }

  function marcarModificado() {
    modificado = true;
  }

  /* ----- Color de la letra ----- */

  /** Cambia el color de letra de una diapositiva y refleja el cambio sin redibujar los campos. */
  function elegirColor(indice, valor, { salvo } = {}) {
    borrador[indice].colorTexto = valor;
    const tarjeta = lista.querySelector(`[data-indice="${indice}"]`);
    const color = valor ?? COLOR_LETRA_MARCA;
    tarjeta.querySelector('[data-d-color]').value = color;
    const codigo = tarjeta.querySelector('[data-d-codigo]');
    if (codigo !== salvo) codigo.value = color;
    codigo.removeAttribute('aria-invalid');
    tarjeta.querySelectorAll('[data-accion="elegir-color"]').forEach((boton) => {
      boton.setAttribute('aria-pressed', String(boton.dataset.valor === color));
    });
    marcarModificado();
    pintarPrevias(indice);
  }

  function activarCuentagotas(indice) {
    terminarCuentagotas();
    cuentagotas = indice;
    lista.querySelector(`[data-indice="${indice}"]`).classList.add('diapositiva-editor--cuentagotas');
    mostrarAviso('Tocá un punto de la foto para usar ese color (Esc para cancelar).');
  }

  function terminarCuentagotas() {
    lista.querySelector('.diapositiva-editor--cuentagotas')?.classList.remove('diapositiva-editor--cuentagotas');
    cuentagotas = null;
  }

  /**
   * Lee el color del punto tocado en una vista previa. La foto cubre el marco
   * (como object-fit: cover), así que se convierte el punto a coordenadas de
   * la foto original y se lee ese píxel con un canvas.
   */
  async function tomarColor(marco, evento) {
    const indice = cuentagotas;
    terminarCuentagotas();
    const caja = marco.getBoundingClientRect();
    const foto = marco.querySelector('img');
    try {
      const imagen = new Image();
      imagen.crossOrigin = 'anonymous'; // las fotos de Supabase permiten leerse desde otra página
      imagen.src = foto.currentSrc || foto.src;
      await imagen.decode();
      const escala = Math.max(caja.width / imagen.naturalWidth, caja.height / imagen.naturalHeight);
      const x = (evento.clientX - caja.left - (caja.width - imagen.naturalWidth * escala) / 2) / escala;
      const y = (evento.clientY - caja.top - (caja.height - imagen.naturalHeight * escala) / 2) / escala;

      const lienzo = document.createElement('canvas');
      lienzo.width = 1;
      lienzo.height = 1;
      const contexto = lienzo.getContext('2d');
      contexto.drawImage(imagen, Math.round(x), Math.round(y), 1, 1, 0, 0, 1, 1);
      const [rojo, verde, azul] = contexto.getImageData(0, 0, 1, 1).data;
      const hex = `#${[rojo, verde, azul].map((c) => c.toString(16).padStart(2, '0')).join('')}`;
      elegirColor(indice, hex);
      mostrarAviso(`Color tomado de la foto: ${hex}.`);
    } catch {
      mostrarAviso('No se pudo leer el color de esta foto. Elegilo con el selector o el código.', 'error');
    }
  }

  /* ----- Fotos ----- */

  const urlTemporal = (blob) => {
    const url = URL.createObjectURL(blob);
    urlsTemporales.push(url);
    return url;
  };

  /**
   * Abre el recortador y devuelve { archivo, url, encuadre, fuente } listo para
   * el borrador, o null. `fuente` es la foto de la que salió (puede ser "otra foto").
   */
  async function recortar(archivo, formato, { permitirOtraFoto = false, encuadre = null } = {}) {
    try {
      const detalle = await recortarImagen(archivo, { ...RECORTE[formato], permitirOtraFoto, encuadre, conDetalle: true });
      if (!detalle) return null;
      return { archivo: detalle.recorte, url: urlTemporal(detalle.recorte), encuadre: detalle.encuadre, fuente: detalle.fuente };
    } catch {
      mostrarAviso(`No se pudo abrir "${archivo.name ?? 'la foto'}". ¿Es una imagen?`, 'error');
      return null;
    }
  }

  /** Foto original achicada a un tamaño razonable para guardarla. */
  const prepararOriginal = (archivo) => optimizarImagen(archivo, LADO_ORIGINAL);

  /** Guarda en el borrador la foto original de un formato (la misma Blob si se repite). */
  async function asignarOriginal(diapositiva, formato, fuente, original) {
    const campos = ORIGINAL[formato];
    const blob = fuente === original.entrada ? original.blob : await prepararOriginal(fuente);
    diapositiva[campos.archivo] = blob;
    diapositiva[campos.url] = blob === original.blob && original.url ? original.url : urlTemporal(blob);
    diapositiva[campos.ruta] = null;
  }

  async function agregarDiapositiva(archivo) {
    let blob;
    try {
      blob = await prepararOriginal(archivo);
    } catch {
      mostrarAviso(`No se pudo abrir "${archivo.name}". ¿Es una imagen?`, 'error');
      return;
    }
    const original = { entrada: blob, blob, url: urlTemporal(blob) };
    const escritorio = await recortar(blob, 'escritorio');
    if (!escritorio) return;
    const movil = await recortar(blob, 'movil', { permitirOtraFoto: true });
    if (!movil) mostrarAviso('Sin versión para celular: en celulares se va a ver la horizontal, recortada al centro.');

    const nueva = {
      id: crypto.randomUUID(),
      titulo: '',
      subtitulo: '',
      enlace: '',
      textoBoton: '',
      activa: true,
      url: escritorio.url,
      archivo: escritorio.archivo,
      urlMovil: movil?.url ?? null,
      archivoMovil: movil?.archivo ?? null,
      encuadre: { escritorio: escritorio.encuadre, movil: movil?.encuadre ?? null },
    };
    await asignarOriginal(nueva, 'escritorio', escritorio.fuente, original);
    if (movil) await asignarOriginal(nueva, 'movil', movil.fuente, original);
    borrador.push(nueva);
    marcarModificado();
    pintar();
    lista.querySelector(`[data-indice="${borrador.length - 1}"] [data-d="titulo"]`)?.focus();
  }

  async function cambiarFoto(indice, formato, archivo) {
    let blob;
    try {
      blob = await prepararOriginal(archivo);
    } catch {
      mostrarAviso(`No se pudo abrir "${archivo.name}". ¿Es una imagen?`, 'error');
      return;
    }
    const recorte = await recortar(blob, formato);
    if (!recorte) return;
    aplicarRecorte(borrador[indice], formato, recorte);
    await asignarOriginal(borrador[indice], formato, recorte.fuente, { entrada: blob, blob, url: null });
    marcarModificado();
    pintar();
  }

  function aplicarRecorte(diapositiva, formato, recorte) {
    if (formato === 'escritorio') Object.assign(diapositiva, { url: recorte.url, archivo: recorte.archivo });
    else Object.assign(diapositiva, { urlMovil: recorte.url, archivoMovil: recorte.archivo });
    diapositiva.encuadre = { ...(diapositiva.encuadre ?? {}), [formato]: recorte.encuadre };
  }

  /**
   * Vuelve a abrir el recortador con la foto original y el encuadre de la vez
   * anterior. Las diapositivas de antes de la migración 07 no tienen original:
   * se encuadra sobre la foto ya recortada (se puede acercar, no alejar).
   */
  async function reencuadrar(indice, formato) {
    const diapositiva = borrador[indice];
    const campos = ORIGINAL[formato];
    // El celular sin foto propia sale de la original de escritorio.
    const usaEscritorio = formato === 'movil' && !diapositiva.urlMovil;
    const desde = usaEscritorio ? ORIGINAL.escritorio : campos;
    let fuente = diapositiva[desde.archivo] ?? null;
    const urlFuente = diapositiva[desde.url] ?? null;
    let sinOriginal = false;

    try {
      if (!fuente && urlFuente) fuente = await (await fetch(urlFuente)).blob();
      if (!fuente) {
        sinOriginal = true;
        const actual = formato === 'movil' && diapositiva.urlMovil ? diapositiva.urlMovil : diapositiva.url;
        fuente = await (await fetch(actual)).blob();
      }
    } catch {
      mostrarAviso('No se pudo abrir la foto para encuadrarla. Probá de nuevo o subila otra vez con "Cambiar foto".', 'error');
      return false;
    }
    if (sinOriginal) {
      mostrarAviso('Esta foto se subió antes de poder reencuadrar: podés acercarla y moverla. Para tener más margen, volvé a subirla con "Cambiar foto".');
    }

    const encuadre = sinOriginal || usaEscritorio ? null : diapositiva.encuadre?.[formato] ?? null;
    const recorte = await recortar(fuente, formato, { encuadre });
    if (!recorte) return false;
    aplicarRecorte(diapositiva, formato, recorte);
    if (sinOriginal || usaEscritorio) {
      // Desde ahora esta es la foto de base para volver a encuadrar.
      if (usaEscritorio && diapositiva[ORIGINAL.escritorio.ruta] && !diapositiva[ORIGINAL.escritorio.archivo]) {
        diapositiva[campos.ruta] = diapositiva[ORIGINAL.escritorio.ruta];
        diapositiva[campos.url] = diapositiva[ORIGINAL.escritorio.url];
        diapositiva[campos.archivo] = null;
      } else {
        diapositiva[campos.archivo] = recorte.fuente;
        diapositiva[campos.url] = urlTemporal(recorte.fuente);
        diapositiva[campos.ruta] = null;
      }
    }
    pintar();
  }

  /* ----- Acciones (botones) ----- */

  function mover(desde, hasta) {
    const [diapositiva] = borrador.splice(desde, 1);
    borrador.splice(hasta, 0, diapositiva);
    pintar();
    const accion = desde > hasta ? 'subir' : 'bajar';
    lista.querySelector(`[data-indice="${hasta}"] [data-accion="${accion}"]:not(:disabled)`)?.focus();
  }

  const acciones = {
    'elegir-color'(indice, boton) {
      elegirColor(indice, boton.dataset.valor);
      return false; // elegirColor ya marca el cambio
    },
    'color-marca'(indice) {
      elegirColor(indice, null);
      return false;
    },
    'tomar-color'(indice) {
      activarCuentagotas(indice);
      return false;
    },
    async 'agregar-color'(indice) {
      const valor = borrador[indice].colorTexto ?? COLOR_LETRA_MARCA;
      if (PALETA_MARCA.some((c) => c.valor === valor) || paleta.includes(valor)) {
        mostrarAviso('Ese color ya está en la paleta.');
        return false;
      }
      try {
        await repositorio.guardarPaleta([...paleta, valor]);
        paleta = [...paleta, valor];
        pintar();
        mostrarAviso(`${valor} agregado a la paleta.`);
      } catch (error) {
        mostrarAviso(error.message, 'error');
      }
      return false;
    },
    reencuadrar: (indice, boton) => reencuadrar(indice, boton.dataset.formato),
    subir: (indice) => mover(indice, indice - 1),
    bajar: (indice) => mover(indice, indice + 1),
    'quitar-movil'(indice) {
      Object.assign(borrador[indice], {
        urlMovil: null, archivoMovil: null, rutaMovil: null,
        archivoOriginalMovil: null, urlOriginalMovil: null, rutaOriginalMovil: null,
      });
      pintar();
    },
    quitar(indice) {
      if (!confirm('¿Quitar esta diapositiva del carrusel?')) return false;
      borrador.splice(indice, 1);
      pintar();
    },
    descartar() {
      if (!modificado || !confirm('¿Descartar los cambios sin guardar?')) return false;
      borrador = structuredClone(original);
      modificado = false;
      mostrarErrores([]);
      pintar();
      return false;
    },
  };

  /* ----- Guardado ----- */

  function mostrarErrores(errores) {
    cajaErrores.hidden = !errores.length;
    cajaErrores.innerHTML = errores.length
      ? `<p><strong>No se pudo guardar:</strong></p><ul>${errores.map((e) => `<li>${esc(e)}</li>`).join('')}</ul>`
      : '';
    if (errores.length) cajaErrores.focus();
  }

  async function guardar() {
    if (guardando) return;
    if (borrador.length && !borrador.some((d) => d.activa)) {
      const seguir = confirm('Ninguna diapositiva está activa: la web va a mostrar las de ejemplo. ¿Guardar igual?');
      if (!seguir) return;
    }

    guardando = true;
    botonGuardar.disabled = true;
    botonGuardar.textContent = 'Guardando…';
    try {
      await repositorio.guardarPortada(
        borrador.map((d) => ({ ...d, titulo: d.titulo.trim(), subtitulo: d.subtitulo.trim(), textoBoton: d.textoBoton.trim() })),
      );
      // Se recarga para tener las rutas definitivas de las fotos subidas.
      original = await repositorio.listarPortada();
      borrador = structuredClone(original);
      modificado = false;
      mostrarErrores([]);
      pintar();
      mostrarAviso('Portada guardada.');
    } catch (error) {
      mostrarErrores([error.message]);
    } finally {
      guardando = false;
      botonGuardar.disabled = false;
      botonGuardar.textContent = 'Guardar';
    }
  }

  /* ----- Eventos ----- */

  const control = new AbortController();
  const { signal } = control;

  const indiceDe = (elemento) => Number(elemento.closest('[data-indice]')?.dataset.indice);

  // Campos de texto, destino del botón y "Activa": actualizan el borrador y la vista previa.
  /** Estilo del botón y de la letra (fondo del botón, sombra o borde). */
  function actualizarEstilo(control) {
    const indice = indiceDe(control);
    const diapositiva = borrador[indice];
    const estilo = (diapositiva.estilo = { ...(diapositiva.estilo ?? {}) });
    const tarjeta = control.closest('[data-indice]');

    if ('estiloBoton' in control.dataset) {
      estilo.botonFondo = control.value === 'otro' ? (estilo.botonFondo ?? COLOR_BOTON_INICIAL) : null;
      tarjeta.querySelector('[data-fila-boton]').hidden = control.value !== 'otro';
    } else if ('estiloEfecto' in control.dataset) {
      estilo.efecto = control.value;
      estilo.efectoColor ??= COLOR_EFECTO_INICIAL;
      tarjeta.querySelector('[data-fila-efecto]').hidden = control.value === 'ninguno';
    } else {
      // Selector o código de color del botón o del efecto.
      const campo = control.dataset.estiloColor ?? control.dataset.estiloCodigo;
      const valor = control.value.trim().replace(/^#?/, '#').toLowerCase();
      const valido = esColorValido(valor);
      control.toggleAttribute('aria-invalid', !valido);
      if (!valido) return;
      estilo[campo] = valor;
      const pareja = 'estiloColor' in control.dataset ? `[data-estilo-codigo="${campo}"]` : `[data-estilo-color="${campo}"]`;
      tarjeta.querySelector(pareja).value = valor;
    }
    marcarModificado();
    pintarPrevias(indice);
  }

  const actualizar = (e) => {
    const datos = e.target.dataset;
    if ('estiloBoton' in datos || 'estiloEfecto' in datos || 'estiloColor' in datos || 'estiloCodigo' in datos) {
      return actualizarEstilo(e.target);
    }

    // Color de la letra: selector o código (este último solo si es válido).
    if ('dColor' in e.target.dataset) return elegirColor(indiceDe(e.target), e.target.value.toLowerCase());
    if ('dCodigo' in e.target.dataset) {
      const valor = e.target.value.trim().replace(/^#?/, '#').toLowerCase();
      e.target.toggleAttribute('aria-invalid', !esColorValido(valor));
      if (esColorValido(valor)) elegirColor(indiceDe(e.target), valor, { salvo: e.target });
      return;
    }

    const campo = e.target.dataset.d;
    const indice = indiceDe(e.target);
    const diapositiva = borrador[indice];
    if (!campo || !diapositiva) return;
    diapositiva[campo] = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    marcarModificado();
    pintarPrevias(indice);
  };
  formulario.addEventListener('input', actualizar, { signal });

  formulario.addEventListener('change', (e) => {
    if (e.target === entradaFotos) {
      const [archivo] = entradaFotos.files;
      entradaFotos.value = '';
      if (archivo) agregarDiapositiva(archivo);
      return;
    }
    const formato = e.target.dataset.cambiarFoto;
    if (formato) {
      const [archivo] = e.target.files;
      if (archivo) cambiarFoto(indiceDe(e.target), formato, archivo);
      return;
    }
    actualizar(e);
    // "Activa" cambia la etiqueta de la tarjeta.
    if (e.target.dataset.d === 'activa') {
      const indice = indiceDe(e.target);
      pintar();
      lista.querySelector(`[data-indice="${indice}"] [data-d="activa"]`)?.focus();
    }
  }, { signal });

  formulario.addEventListener('click', async (e) => {
    // Con el cuentagotas activo, tocar la vista previa de esa diapositiva toma el color.
    const marco = e.target.closest('[data-previa]');
    if (cuentagotas !== null && marco && indiceDe(marco) === cuentagotas) return tomarColor(marco, e);

    const boton = e.target.closest('[data-accion]');
    if (!boton) return;
    if ((await acciones[boton.dataset.accion](indiceDe(boton), boton)) !== false) marcarModificado();
  }, { signal });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && cuentagotas !== null) terminarCuentagotas();
  }, { signal });

  formulario.addEventListener('submit', (e) => {
    e.preventDefault();
    guardar();
  }, { signal });

  window.addEventListener('beforeunload', (e) => {
    if (modificado) e.preventDefault();
  }, { signal });

  pintar();

  return {
    puedeSalir: () => !modificado || confirm('Tenés cambios sin guardar en la portada. ¿Salir igual?'),
    limpiar: () => {
      control.abort();
      observadorPrevias.disconnect();
      urlsTemporales.forEach((url) => URL.revokeObjectURL(url));
    },
  };
}

/* -------------------------------------------------------------------------- */
/* HTML                                                                       */
/* -------------------------------------------------------------------------- */

function diapositivaHtml(d, indice, total, destinos, paleta) {
  // Si el enlace guardado ya no existe (ej: categoría renombrada), se conserva igual.
  const conocido = destinos.some((x) => x.enlace === d.enlace);
  const opciones = [...destinos, ...(conocido ? [] : [{ enlace: d.enlace, texto: `Otro: ${d.enlace}` }])]
    .map((x) => `<option value="${esc(x.enlace)}" ${x.enlace === d.enlace ? 'selected' : ''}>${esc(x.texto)}</option>`)
    .join('');

  return `
    <li class="diapositiva-editor${d.activa ? '' : ' diapositiva-editor--inactiva'}" data-indice="${indice}">
      <div class="diapositiva-editor__encabezado">
        <strong>${d.activa ? `Diapositiva ${indice + 1}` : `Diapositiva ${indice + 1} · inactiva`}</strong>
      </div>

      <div class="previas">
        ${previaHtml(d, 'escritorio')}
        ${previaHtml(d, 'movil')}
      </div>

      <div class="diapositiva-editor__campos">
        <label class="campo">
          <span class="campo__etiqueta">Título <small>(opcional)</small></span>
          <input class="campo__control" data-d="titulo" value="${esc(d.titulo)}" maxlength="60"
                 placeholder="Ej: Piezas hechas a mano" />
        </label>
        <label class="campo">
          <span class="campo__etiqueta">Subtítulo <small>(opcional)</small></span>
          <input class="campo__control" data-d="subtitulo" value="${esc(d.subtitulo)}" maxlength="120"
                 placeholder="Ej: Piedras naturales elegidas una por una." />
        </label>
        <div class="diapositiva-editor__boton">
          <label class="campo">
            <span class="campo__etiqueta">Botón <small>(opcional)</small>: lleva a</span>
            <select class="campo__control" data-d="enlace">${opciones}</select>
          </label>
          <label class="campo">
            <span class="campo__etiqueta">Texto del botón</span>
            <input class="campo__control" data-d="textoBoton" value="${esc(d.textoBoton)}" maxlength="30"
                   placeholder="Ver colección" />
          </label>
        </div>
        ${colorLetraHtml(d, paleta)}
        ${estiloHtml(d, indice)}
        <label class="interruptor">
          <input type="checkbox" data-d="activa" ${d.activa ? 'checked' : ''} />
          <span class="interruptor__texto">Activa (se muestra en la web)</span>
        </label>
      </div>

      <div class="foto-editor__acciones">
        <button type="button" class="boton-icono" data-accion="subir" ${indice === 0 ? 'disabled' : ''}
                aria-label="Mover antes" title="Mover antes">←</button>
        <button type="button" class="boton-icono" data-accion="bajar" ${indice === total - 1 ? 'disabled' : ''}
                aria-label="Mover después" title="Mover después">→</button>
        <button type="button" class="boton-texto boton-texto--peligro" data-accion="quitar">Quitar diapositiva</button>
      </div>
    </li>`;
}

/** Color de título y subtítulo: paleta, selector, código y cuentagotas. */
function colorLetraHtml(d, paleta) {
  const actual = d.colorTexto ?? COLOR_LETRA_MARCA;
  const muestra = (valor, nombre) => `
    <button type="button" class="paleta__color" data-accion="elegir-color" data-valor="${valor}"
            style="background: ${valor}" title="${esc(nombre)} (${valor})" aria-label="${esc(nombre)}"
            aria-pressed="${valor === actual}"></button>`;
  return `
    <div class="campo">
      <span class="campo__etiqueta">Color de la letra</span>
      <div class="color-campo__fila">
        <input type="color" class="color-campo__selector" data-d-color value="${actual}" aria-label="Color de la letra" />
        <input class="campo__control color-campo__codigo" data-d-codigo value="${actual}" maxlength="7"
               spellcheck="false" autocomplete="off" aria-label="Código del color de la letra" />
        <button type="button" class="boton-texto" data-accion="tomar-color">Tomar de la foto</button>
        <button type="button" class="boton-texto" data-accion="color-marca">Color de marca</button>
      </div>
      <div class="paleta" role="group" aria-label="Paleta">
        ${PALETA_MARCA.map((c) => muestra(c.valor, c.nombre)).join('')}
        ${paleta.map((valor) => muestra(valor, `Color guardado ${valor}`)).join('')}
        <button type="button" class="paleta__agregar" data-accion="agregar-color"
                title="Agregar el color elegido a la paleta" aria-label="Agregar el color elegido a la paleta">+</button>
      </div>
    </div>`;
}

/** Fondo del botón y efecto de la letra (sombra o borde). */
function estiloHtml(d, indice) {
  const { botonFondo = null, efecto = 'ninguno', efectoColor = COLOR_EFECTO_INICIAL } = d.estilo ?? {};
  const opcion = (nombre, valor, texto, marcado, dato) => `
    <label><input type="radio" name="${nombre}-${indice}" value="${valor}" ${dato} ${marcado ? 'checked' : ''} /><span>${texto}</span></label>`;
  const colorFila = (campo, valor, atributo, oculta, etiqueta) => `
    <div class="color-campo__fila" ${atributo} ${oculta ? 'hidden' : ''}>
      <input type="color" class="color-campo__selector" data-estilo-color="${campo}" value="${valor}" aria-label="${etiqueta}" />
      <input class="campo__control color-campo__codigo" data-estilo-codigo="${campo}" value="${valor}" maxlength="7"
             spellcheck="false" autocomplete="off" aria-label="Código: ${etiqueta}" />
    </div>`;

  return `
    <fieldset class="campo">
      <legend class="campo__etiqueta">Fondo del botón</legend>
      <div class="segmentado segmentado--chico">
        ${opcion('boton', 'tenue', 'Color de la letra, más tenue', !botonFondo, 'data-estilo-boton')}
        ${opcion('boton', 'otro', 'Otro color', Boolean(botonFondo), 'data-estilo-boton')}
      </div>
      ${colorFila('botonFondo', botonFondo ?? COLOR_BOTON_INICIAL, 'data-fila-boton', !botonFondo, 'Color de fondo del botón')}
      <span class="campo__ayuda">La letra del botón es la misma que la del título. Al pasar el puntero se intensifica.</span>
    </fieldset>

    <fieldset class="campo">
      <legend class="campo__etiqueta">Efecto en la letra</legend>
      <div class="segmentado segmentado--chico">
        ${opcion('efecto', 'ninguno', 'Ninguno', efecto === 'ninguno', 'data-estilo-efecto')}
        ${opcion('efecto', 'sombra', 'Sombra', efecto === 'sombra', 'data-estilo-efecto')}
        ${opcion('efecto', 'borde', 'Borde', efecto === 'borde', 'data-estilo-efecto')}
      </div>
      ${colorFila('efectoColor', efectoColor, 'data-fila-efecto', efecto === 'ninguno', 'Color de la sombra o el borde')}
      <span class="campo__ayuda">Ayuda a que el título y el subtítulo se lean sobre fotos claras o con mucho detalle.</span>
    </fieldset>`;
}

/** Vista previa de un formato, con su botón para cambiar la foto. */
function previaHtml(d, formato) {
  const esMovil = formato === 'movil';
  const usaEscritorio = esMovil && !d.urlMovil;
  return `
    <figure class="previa previa--${formato}">
      <div class="previa__marco" data-previa="${formato}">
        <div class="previa__lienzo" style="width: ${LIENZO_PREVIA[formato].ancho}px; height: ${LIENZO_PREVIA[formato].alto}px">
          ${previaContenidoHtml(d, formato)}
        </div>
      </div>
      <figcaption class="previa__pie">
        <span>${esMovil ? 'Celular' : 'Escritorio'}${usaEscritorio ? ' · usa la horizontal' : ''}</span>
        <button type="button" class="boton-texto" data-accion="reencuadrar" data-formato="${formato}">Editar encuadre</button>
        <label class="boton-texto subir-fotos">
          <input type="file" accept="image/*" class="visualmente-oculto" data-cambiar-foto="${formato}" />
          ${usaEscritorio ? 'Otra foto' : 'Cambiar foto'}
        </label>
        ${esMovil && d.urlMovil
          ? '<button type="button" class="boton-texto" data-accion="quitar-movil">Usar la horizontal</button>'
          : ''}
      </figcaption>
    </figure>`;
}

/** Interior de la vista previa: misma estructura que una diapositiva del carrusel. */
function previaContenidoHtml(d, formato) {
  const foto = formato === 'movil' ? { url: d.urlMovil || d.url } : { url: d.url };
  const texto = textoPortadaHtml(d);
  return `
    <div class="carrusel__diapositiva es-activa${texto ? ' carrusel__diapositiva--con-texto' : ''}">
      ${imagenPortadaHtml(foto)}
      ${texto}
    </div>`;
}
