/**
 * Sección "Secciones": mosaicos de la parte inferior de la página de inicio
 * (foto + texto, ej: "Ver collares", que llevan a una categoría).
 * Ruta: #/secciones
 *
 * Igual que la portada, trabaja sobre un "borrador" y nada se guarda hasta
 * tocar "Guardar". Las fotos se recortan en formato horizontal (2:1).
 */

import { mostrarAviso } from '../componentes/avisos.js';
import { recortarImagen } from '../componentes/recortador.js';
import { destinosDeEnlace, opcionesDestinoHtml } from '../utilidades/destinos.js';
import { seccionTileHtml } from '../../js/componentes/secciones.js';
import { ESTILO_SECCIONES, FORMATO_SECCION } from '../../js/servicios/secciones.js';
import { esc } from '../../js/utilidades/html.js';

/** @param {{ contenedor: HTMLElement, repositorio: Object }} contexto */
export async function vistaSecciones({ contenedor, repositorio }) {
  contenedor.innerHTML = '<p class="cargando" role="status">Cargando…</p>';

  let original;
  let estiloOriginal;
  let categorias;
  try {
    [original, categorias, estiloOriginal] = await Promise.all([repositorio.listarSecciones(), repositorio.listarCategorias(), repositorio.obtenerEstiloSecciones()]);
  } catch (error) {
    contenedor.innerHTML = `<p class="vacio">No se pudieron cargar las secciones: ${esc(error.message)}</p>`;
    return {};
  }

  let borrador = structuredClone(original);
  let estilo = { ...estiloOriginal };
  const destinos = destinosDeEnlace(categorias, 'Sin enlace');
  const urlsTemporales = [];
  let modificado = false;
  let guardando = false;

  contenedor.innerHTML = `
    <form class="editor" novalidate>
      <div class="admin-titulo">
        <h1>Secciones</h1>
      </div>
      <p class="panel__ayuda portada-ayuda">
        Mosaicos con foto que aparecen en la página de inicio, a continuación de los productos destacados, por ejemplo
        "Ver collares". Se muestran de a tres por fila en computadora y de a uno en celular.
      </p>

      <div class="editor__errores" role="alert" tabindex="-1" hidden data-errores></div>

      <section class="panel" aria-labelledby="titulo-estilo-secciones">
        <h2 class="panel__titulo" id="titulo-estilo-secciones">Texto sobre las fotos</h2>
        <p class="panel__ayuda">Se ve igual en todas las secciones.</p>
        <div class="secciones-estilo" data-estilo></div>
      </section>

      <ul class="diapositivas-editor" data-secciones></ul>

      <label class="boton boton--contorno boton--chico subir-fotos">
        <input type="file" accept="image/*" class="visualmente-oculto" data-subir />
        + Agregar sección
      </label>

      <div class="editor__barra">
        <button type="button" class="boton boton--contorno" data-accion="descartar">Descartar</button>
        <button type="submit" class="boton">Guardar</button>
      </div>
    </form>`;

  const formulario = contenedor.querySelector('form');
  const lista = formulario.querySelector('[data-secciones]');
  const entradaFotos = formulario.querySelector('[data-subir]');
  const cajaErrores = formulario.querySelector('[data-errores]');
  const botonGuardar = formulario.querySelector('[type="submit"]');

  function pintarEstilo() {
    const selector = (clave, etiqueta) => `
      <label class="campo">
        <span class="campo__etiqueta">${etiqueta}</span>
        <select class="campo__control" data-e="${clave}">
          ${Object.entries(ESTILO_SECCIONES[clave]).map(([valor, texto]) => `<option value="${valor}" ${estilo[clave] === valor ? 'selected' : ''}>${texto}</option>`).join('')}
        </select>
      </label>`;
    formulario.querySelector('[data-estilo]').innerHTML = `
      ${selector('vertical', 'Altura')}${selector('horizontal', 'Lado')}${selector('tamano', 'Tamaño')}
      <label class="campo">
        <span class="campo__etiqueta">Color</span>
        <input type="color" class="color-campo__selector" data-e="color" value="${esc(estilo.color)}" />
      </label>`;
  }

  function pintar() {
    lista.innerHTML = borrador.length
      ? borrador.map((s, i) => seccionHtml(s, i, borrador.length, destinos, estilo)).join('')
      : '<li class="fotos-editor__vacio">Todavía no hay secciones. Agregá la primera con el botón de abajo.</li>';
  }

  /** Actualiza solo la vista previa de una sección (sin tocar los campos). */
  function pintarPrevia(indice) {
    const previa = lista.querySelector(`[data-indice="${indice}"] [data-previa]`);
    previa.innerHTML = seccionTileHtml(borrador[indice], estilo);
  }

  function marcarModificado() {
    modificado = true;
  }

  /** Abre el recortador y devuelve { archivo, url } para el borrador, o null. */
  async function recortar(archivo) {
    try {
      const recorte = await recortarImagen(archivo, {
        ...FORMATO_SECCION,
        titulo: 'Foto de la sección',
        ayuda: 'Formato horizontal, como se ve en la página de inicio.',
      });
      if (!recorte) return null;
      const url = URL.createObjectURL(recorte);
      urlsTemporales.push(url);
      return { archivo: recorte, url };
    } catch {
      mostrarAviso(`No se pudo abrir "${archivo.name}". ¿Es una imagen?`, 'error');
      return null;
    }
  }

  async function agregarSeccion(archivo) {
    const foto = await recortar(archivo);
    if (!foto) return;
    borrador.push({ id: crypto.randomUUID(), titulo: '', enlace: '', activa: true, ...foto });
    marcarModificado();
    pintar();
    lista.querySelector(`[data-indice="${borrador.length - 1}"] [data-s="titulo"]`)?.focus();
  }

  async function cambiarFoto(indice, archivo) {
    const foto = await recortar(archivo);
    if (!foto) return;
    Object.assign(borrador[indice], foto);
    marcarModificado();
    pintar();
  }

  /* ----- Acciones (botones) ----- */

  function mover(desde, hasta) {
    const [seccion] = borrador.splice(desde, 1);
    borrador.splice(hasta, 0, seccion);
    pintar();
    const accion = desde > hasta ? 'subir' : 'bajar';
    lista.querySelector(`[data-indice="${hasta}"] [data-accion="${accion}"]:not(:disabled)`)?.focus();
  }

  const acciones = {
    subir: (indice) => mover(indice, indice - 1),
    bajar: (indice) => mover(indice, indice + 1),
    quitar(indice) {
      if (!confirm('¿Quitar esta sección?')) return false;
      borrador.splice(indice, 1);
      pintar();
    },
    descartar() {
      if (!modificado || !confirm('¿Descartar los cambios sin guardar?')) return false;
      borrador = structuredClone(original);
      estilo = { ...estiloOriginal };
      modificado = false;
      mostrarErrores([]);
      pintarEstilo();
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
    guardando = true;
    botonGuardar.disabled = true;
    botonGuardar.textContent = 'Guardando…';
    try {
      await repositorio.guardarSecciones(borrador.map((s) => ({ ...s, titulo: s.titulo.trim() })), estilo);
      estiloOriginal = { ...estilo };
      original = await repositorio.listarSecciones();
      borrador = structuredClone(original);
      modificado = false;
      mostrarErrores([]);
      pintar();
      mostrarAviso('Secciones guardadas.');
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

  const actualizar = (e) => {
    if (e.target.dataset.e) {
      estilo[e.target.dataset.e] = e.target.value;
      marcarModificado();
      borrador.forEach((_, i) => pintarPrevia(i));
      return;
    }
    const campo = e.target.dataset.s;
    const indice = indiceDe(e.target);
    const seccion = borrador[indice];
    if (!campo || !seccion) return;
    seccion[campo] = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    marcarModificado();
    pintarPrevia(indice);
  };
  formulario.addEventListener('input', actualizar, { signal });

  formulario.addEventListener('change', (e) => {
    if (e.target === entradaFotos || 'cambiarFoto' in e.target.dataset) {
      const [archivo] = e.target.files;
      const indice = indiceDe(e.target);
      e.target.value = '';
      if (!archivo) return;
      if (e.target === entradaFotos) agregarSeccion(archivo);
      else cambiarFoto(indice, archivo);
      return;
    }
    actualizar(e);
    if (e.target.dataset.s === 'activa') {
      const indice = indiceDe(e.target);
      pintar();
      lista.querySelector(`[data-indice="${indice}"] [data-s="activa"]`)?.focus();
    }
  }, { signal });

  formulario.addEventListener('click', (e) => {
    const boton = e.target.closest('[data-accion]');
    if (!boton) return;
    if (acciones[boton.dataset.accion](indiceDe(boton)) !== false) marcarModificado();
  }, { signal });

  formulario.addEventListener('submit', (e) => {
    e.preventDefault();
    guardar();
  }, { signal });

  window.addEventListener('beforeunload', (e) => {
    if (modificado) e.preventDefault();
  }, { signal });

  pintarEstilo();
  pintar();

  return {
    puedeSalir: () => !modificado || confirm('Tenés cambios sin guardar en las secciones. ¿Salir igual?'),
    limpiar: () => {
      control.abort();
      urlsTemporales.forEach((url) => URL.revokeObjectURL(url));
    },
  };
}

/* -------------------------------------------------------------------------- */
/* HTML                                                                       */
/* -------------------------------------------------------------------------- */

function seccionHtml(s, indice, total, destinos, estilo) {
  return `
    <li class="diapositiva-editor${s.activa ? '' : ' diapositiva-editor--inactiva'}" data-indice="${indice}">
      <div class="diapositiva-editor__encabezado">
        <strong>${s.activa ? `Sección ${indice + 1}` : `Sección ${indice + 1} · inactiva`}</strong>
      </div>

      <div class="seccion-editor">
        <div class="seccion-editor__previa" data-previa>${seccionTileHtml(s, estilo)}</div>

        <div>
          <label class="campo">
            <span class="campo__etiqueta">Texto</span>
            <input class="campo__control" data-s="titulo" value="${esc(s.titulo)}" maxlength="40"
                   placeholder="Ej: Ver collares" />
          </label>
          <label class="campo">
            <span class="campo__etiqueta">Lleva a</span>
            <select class="campo__control" data-s="enlace">${opcionesDestinoHtml(destinos, s.enlace, esc)}</select>
          </label>
          <label class="interruptor">
            <input type="checkbox" data-s="activa" ${s.activa ? 'checked' : ''} />
            <span class="interruptor__texto">Activa (se muestra en la web)</span>
          </label>
        </div>
      </div>

      <div class="foto-editor__acciones">
        <button type="button" class="boton-icono" data-accion="subir" ${indice === 0 ? 'disabled' : ''}
                aria-label="Mover antes" title="Mover antes">←</button>
        <button type="button" class="boton-icono" data-accion="bajar" ${indice === total - 1 ? 'disabled' : ''}
                aria-label="Mover después" title="Mover después">→</button>
        <label class="boton-texto subir-fotos">
          <input type="file" accept="image/*" class="visualmente-oculto" data-cambiar-foto />
          Cambiar foto
        </label>
        <button type="button" class="boton-texto boton-texto--peligro" data-accion="quitar">Quitar sección</button>
      </div>
    </li>`;
}
