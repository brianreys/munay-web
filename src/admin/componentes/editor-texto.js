/**
 * Campo de texto con formato para el panel: negrita, cursiva, subrayado,
 * alineación (izquierda, centro, derecha) y lista con viñetas.
 *
 * Se usa en la descripción de los productos y en "Sobre Munay". Lo que se
 * escribe se guarda como HTML limpio (ver js/utilidades/texto-enriquecido.js).
 * Al pegar texto de otro lado se pega sin formato, para que no se cuelen
 * tipografías ni colores raros.
 *
 * Uso:
 *   contenedor.innerHTML = editorTextoHtml({ id, valor, placeholder });
 *   const editor = conectarEditorTexto(contenedor.querySelector('[data-editor-texto]'), (html) => …);
 */

import { esc } from '../../js/utilidades/html.js';
import { limpiarHtml, textoEnriquecidoHtml } from '../../js/utilidades/texto-enriquecido.js';

const BOTONES = [
  { comando: 'bold', texto: '<strong>N</strong>', titulo: 'Negrita (Ctrl+B)' },
  { comando: 'italic', texto: '<em>C</em>', titulo: 'Cursiva (Ctrl+I)' },
  { comando: 'underline', texto: '<u>S</u>', titulo: 'Subrayado (Ctrl+U)' },
  { separador: true },
  { comando: 'justifyLeft', texto: alineacion('M3 6h18M3 12h12M3 18h16'), titulo: 'Alinear a la izquierda' },
  { comando: 'justifyCenter', texto: alineacion('M3 6h18M6 12h12M4 18h16'), titulo: 'Centrar' },
  { comando: 'justifyRight', texto: alineacion('M3 6h18M9 12h12M5 18h16'), titulo: 'Alinear a la derecha' },
  { separador: true },
  { comando: 'insertUnorderedList', texto: alineacion('M9 6h12M9 12h12M9 18h12M4 6h.01M4 12h.01M4 18h.01'), titulo: 'Lista con viñetas' },
];

function alineacion(trazo) {
  return `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="${trazo}"/></svg>`;
}

/**
 * @param {{ id?: string, valor?: string, placeholder?: string, etiqueta?: string }} opciones
 *   `etiqueta`: texto que lee un lector de pantalla para el campo.
 */
export function editorTextoHtml({ id = '', valor = '', placeholder = '', etiqueta = 'Texto' } = {}) {
  return `
    <div class="editor-texto" data-editor-texto>
      <div class="editor-texto__barra" role="toolbar" aria-label="Formato del texto">
        ${BOTONES.map((b) => (b.separador
          ? '<span class="editor-texto__separador" aria-hidden="true"></span>'
          : `<button type="button" class="editor-texto__boton" data-comando="${b.comando}"
                     title="${esc(b.titulo)}" aria-label="${esc(b.titulo)}" aria-pressed="false">${b.texto}</button>`)).join('')}
      </div>
      <div class="editor-texto__campo campo__control" contenteditable="true" role="textbox" aria-multiline="true"
           ${id ? `id="${esc(id)}"` : ''} aria-label="${esc(etiqueta)}" data-placeholder="${esc(placeholder)}"
           data-campo-texto>${textoEnriquecidoHtml(valor)}</div>
    </div>`;
}

/**
 * Activa la barra y avisa cada cambio con el HTML limpio.
 * @param {HTMLElement} raiz  el elemento [data-editor-texto]
 * @param {(html: string) => void} alCambiar
 * @returns {{ valor: () => string }}
 */
export function conectarEditorTexto(raiz, alCambiar) {
  const campo = raiz.querySelector('[data-campo-texto]');
  const botones = [...raiz.querySelectorAll('[data-comando]')];

  const valor = () => limpiarHtml(campo.innerHTML);

  function actualizarBotones() {
    for (const boton of botones) {
      let activo = false;
      try {
        activo = document.queryCommandState(boton.dataset.comando);
      } catch {
        // Algunos navegadores no informan el estado: el botón queda sin marcar.
      }
      boton.setAttribute('aria-pressed', String(activo));
    }
  }

  // Los botones no le sacan el foco al texto (así el formato se aplica a lo seleccionado).
  raiz.querySelector('[role="toolbar"]').addEventListener('mousedown', (e) => e.preventDefault());

  raiz.addEventListener('click', (e) => {
    const boton = e.target.closest('[data-comando]');
    if (!boton) return;
    campo.focus();
    document.execCommand('defaultParagraphSeparator', false, 'p');
    document.execCommand(boton.dataset.comando);
    actualizarBotones();
    alCambiar(valor());
  });

  campo.addEventListener('focus', () => document.execCommand('defaultParagraphSeparator', false, 'p'));
  campo.addEventListener('input', () => {
    campo.classList.toggle('editor-texto__campo--vacio', !campo.textContent.trim());
    alCambiar(valor());
  });
  campo.addEventListener('keyup', actualizarBotones);
  campo.addEventListener('mouseup', actualizarBotones);

  // Pegar siempre sin formato.
  campo.addEventListener('paste', (e) => {
    e.preventDefault();
    const texto = e.clipboardData?.getData('text/plain') ?? '';
    document.execCommand('insertText', false, texto);
  });

  campo.classList.toggle('editor-texto__campo--vacio', !campo.textContent.trim());
  return { valor };
}
