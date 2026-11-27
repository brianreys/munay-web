/**
 * Paso intermedio para consultar por Instagram.
 *
 * Instagram no deja que una página escriba el mensaje en el chat: el enlace
 * ig.me abre la conversación vacía. Entonces, al tocar "Instagram", primero se
 * copia el mensaje y se explica cómo pegarlo, y recién después se abre el chat.
 * Si el navegador no deja copiar, se muestra el mensaje para copiarlo a mano.
 *
 * Uso: insertar `pasoInstagramHtml(mensaje)` (queda oculto) y, en el clic del
 * botón de Instagram, llamar a `mostrarPasoInstagram(paso, mensaje)`.
 */

import { enlaceInstagram } from '../utilidades/enlaces.js';
import { esc } from '../utilidades/html.js';
import { ICONOS } from './iconos.js';

/** @param {string} mensaje */
export function pasoInstagramHtml(mensaje) {
  return `
    <div class="paso-instagram" data-paso-instagram hidden>
      <p class="paso-instagram__titulo" data-paso-titulo>✓ Copiamos tu mensaje</p>
      <p class="paso-instagram__texto" data-paso-texto>
        Cuando se abra el chat, mantené apretado donde se escribe, tocá <strong>Pegar</strong> y envialo.
      </p>
      <textarea class="paso-instagram__mensaje" rows="6" readonly aria-label="Mensaje para Instagram" hidden>${esc(mensaje)}</textarea>
      <a class="boton boton--ancho" href="${enlaceInstagram(mensaje)}" target="_blank" rel="noopener" data-abrir-instagram>
        ${ICONOS.instagram}<span>Abrir Instagram</span>
      </a>
    </div>`;
}

/**
 * Copia el mensaje y muestra el paso. Llamarla directo desde el clic: los
 * navegadores solo dejan copiar como respuesta a un toque.
 * @param {HTMLElement} paso  el elemento [data-paso-instagram]
 * @param {string} mensaje
 */
export async function mostrarPasoInstagram(paso, mensaje) {
  paso.hidden = false;
  try {
    await navigator.clipboard.writeText(mensaje);
    paso.querySelector('[data-abrir-instagram]').focus();
  } catch {
    // Sin permiso para copiar: el mensaje queda a la vista para copiarlo a mano.
    paso.querySelector('[data-paso-titulo]').textContent = 'Copiá este mensaje';
    paso.querySelector('[data-paso-texto]').innerHTML =
      'Mantené apretado el texto, elegí <strong>Copiar</strong> y pegalo en el chat de Instagram.';
    const area = paso.querySelector('textarea');
    area.hidden = false;
    area.focus();
    area.select();
  }
}
