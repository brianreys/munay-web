/**
 * Información de compra: los desplegables "Envíos", "Medios de pago",
 * "Cuidados de la pieza" y "Cambios" que se ven en TODOS los productos,
 * debajo de la descripción. Ruta: #/compra
 *
 * Un apartado vacío no se muestra en la web. Nada se guarda hasta tocar "Guardar".
 */

import { mostrarAviso } from '../componentes/avisos.js';
import { conectarEditorTexto, editorTextoHtml } from '../componentes/editor-texto.js';
import { APARTADOS_INFO_COMPRA } from '../../js/servicios/info-compra.js';
import { esc } from '../../js/utilidades/html.js';

/** @param {{ contenedor: HTMLElement, repositorio: Object }} contexto */
export async function vistaInfoCompra({ contenedor, repositorio }) {
  contenedor.innerHTML = '<p class="cargando" role="status">Cargando…</p>';

  let original;
  try {
    original = await repositorio.obtenerInfoCompra();
  } catch (error) {
    contenedor.innerHTML = `<p class="vacio">No se pudo cargar la información de compra: ${esc(error.message)}</p>`;
    return {};
  }

  let modificado = false;
  let guardando = false;

  contenedor.innerHTML = `
    <form class="editor" novalidate>
      <div class="admin-titulo">
        <h1>Info de compra</h1>
      </div>
      <p class="panel__ayuda portada-ayuda">
        Se ve en <strong>todos los productos</strong>, debajo de la descripción, en desplegables que se abren al tocarlos.
        Responde las dudas de siempre antes de que escriban. Un apartado vacío no aparece en la web.
      </p>

      <div class="editor__errores" role="alert" tabindex="-1" hidden data-errores></div>

      ${APARTADOS_INFO_COMPRA.map(({ clave, titulo, ayuda }) => `
        <section class="panel" aria-labelledby="titulo-compra-${clave}">
          <h2 class="panel__titulo" id="titulo-compra-${clave}">${esc(titulo)}</h2>
          ${editorTextoHtml({ valor: original[clave] ?? '', placeholder: ayuda, etiqueta: titulo })}
          <span class="campo__ayuda">${esc(ayuda)}</span>
        </section>`).join('')}

      <div class="editor__barra">
        <button type="button" class="boton boton--contorno" data-descartar>Descartar</button>
        <button type="submit" class="boton" data-guardar>Guardar</button>
      </div>
    </form>`;

  const formulario = contenedor.querySelector('form');
  const cajaErrores = formulario.querySelector('[data-errores]');
  const botonGuardar = formulario.querySelector('[data-guardar]');

  const editores = Object.fromEntries(
    [...formulario.querySelectorAll('[data-editor-texto]')].map((raiz, i) => [
      APARTADOS_INFO_COMPRA[i].clave,
      conectarEditorTexto(raiz, () => { modificado = true; }),
    ]),
  );

  async function guardar() {
    if (guardando) return;
    guardando = true;
    botonGuardar.disabled = true;
    botonGuardar.textContent = 'Guardando…';
    try {
      await repositorio.guardarInfoCompra(Object.fromEntries(Object.entries(editores).map(([clave, ed]) => [clave, ed.valor()])));
      modificado = false;
      cajaErrores.hidden = true;
      mostrarAviso('Información de compra guardada.');
    } catch (error) {
      cajaErrores.hidden = false;
      cajaErrores.innerHTML = `<p><strong>No se pudo guardar:</strong> ${esc(error.message)}</p>`;
      cajaErrores.focus();
    } finally {
      guardando = false;
      botonGuardar.disabled = false;
      botonGuardar.textContent = 'Guardar';
    }
  }

  const control = new AbortController();
  const { signal } = control;

  formulario.addEventListener('submit', (e) => {
    e.preventDefault();
    guardar();
  }, { signal });

  formulario.querySelector('[data-descartar]').addEventListener('click', () => {
    if (modificado && confirm('¿Descartar los cambios sin guardar?')) {
      modificado = false;
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    }
  }, { signal });

  window.addEventListener('beforeunload', (e) => {
    if (modificado) e.preventDefault();
  }, { signal });

  return {
    puedeSalir: () => !modificado || confirm('Tenés cambios sin guardar en "Info de compra". ¿Salir igual?'),
    limpiar: () => control.abort(),
  };
}
