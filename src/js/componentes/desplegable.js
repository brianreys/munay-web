/**
 * Desplegable propio (reemplaza al <select> nativo, que en el celular abre
 * una ventana del sistema que no se puede estilizar). La lista se abre
 * hacia abajo, pegada al botón, con el estilo de la página.
 *
 * Accesible: botón con aria-haspopup/aria-expanded y lista role="listbox".
 * Teclado: flechas, Inicio/Fin, Enter o Espacio para elegir, Escape para
 * cerrar. Se cierra también al tocar fuera o al salir con Tab.
 */

import { esc } from '../utilidades/html.js';
import { ICONOS } from './iconos.js';

let contador = 0;

/**
 * @param {{ opciones: {id: string, texto: string}[], valor: string, etiqueta: string }} datos
 * @returns {string}
 */
export function desplegableHtml({ opciones, valor, etiqueta }) {
  const id = `desplegable-${++contador}`;
  const elegida = opciones.find((o) => o.id === valor) ?? opciones[0];
  return `
    <div class="desplegable" data-desplegable data-valor="${esc(elegida.id)}">
      <span class="desplegable__etiqueta" id="${id}-etiqueta">${esc(etiqueta)}</span>
      <button type="button" class="desplegable__boton" id="${id}-boton"
              aria-haspopup="listbox" aria-expanded="false" aria-controls="${id}-lista"
              aria-labelledby="${id}-etiqueta ${id}-boton">
        <span data-desplegable-texto>${esc(elegida.texto)}</span>
        ${ICONOS.flechaAbajo}
      </button>
      <ul class="desplegable__lista" id="${id}-lista" role="listbox" tabindex="-1"
          aria-labelledby="${id}-etiqueta" hidden>
        ${opciones.map((o) => `
          <li class="desplegable__opcion" role="option" id="${id}-${esc(o.id)}" data-valor="${esc(o.id)}"
              aria-selected="${o.id === elegida.id}">${esc(o.texto)}</li>`).join('')}
      </ul>
    </div>`;
}

/**
 * Activa un desplegable ya dibujado.
 * @param {HTMLElement} raiz  el elemento [data-desplegable]
 * @param {(valor: string) => void} alCambiar
 * @returns {() => void} para quitar los eventos
 */
export function activarDesplegable(raiz, alCambiar) {
  const boton = raiz.querySelector('.desplegable__boton');
  const lista = raiz.querySelector('.desplegable__lista');
  const texto = raiz.querySelector('[data-desplegable-texto]');
  const opciones = [...lista.querySelectorAll('[role="option"]')];
  const control = new AbortController();
  const { signal } = control;
  let activa = -1;

  const abierta = () => !lista.hidden;

  function marcarActiva(indice) {
    activa = Math.max(0, Math.min(opciones.length - 1, indice));
    opciones.forEach((o, i) => o.classList.toggle('desplegable__opcion--activa', i === activa));
    lista.setAttribute('aria-activedescendant', opciones[activa].id);
    opciones[activa].scrollIntoView({ block: 'nearest' });
  }

  function abrir() {
    if (abierta()) return;
    lista.hidden = false;
    raiz.classList.add('desplegable--abierto');
    boton.setAttribute('aria-expanded', 'true');
    marcarActiva(opciones.findIndex((o) => o.dataset.valor === raiz.dataset.valor));
    lista.focus({ preventScroll: true });
  }

  function cerrar({ enfocar = true } = {}) {
    if (!abierta()) return;
    lista.hidden = true;
    raiz.classList.remove('desplegable--abierto');
    boton.setAttribute('aria-expanded', 'false');
    lista.removeAttribute('aria-activedescendant');
    if (enfocar) boton.focus({ preventScroll: true });
  }

  function elegir(indice) {
    const opcion = opciones[indice];
    cerrar();
    if (!opcion || opcion.dataset.valor === raiz.dataset.valor) return;
    raiz.dataset.valor = opcion.dataset.valor;
    texto.textContent = opcion.textContent;
    opciones.forEach((o) => o.setAttribute('aria-selected', String(o === opcion)));
    alCambiar(opcion.dataset.valor);
  }

  boton.addEventListener('click', () => (abierta() ? cerrar() : abrir()), { signal });
  boton.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      abrir();
    }
  }, { signal });

  lista.addEventListener('click', (e) => {
    const opcion = e.target.closest('[role="option"]');
    if (opcion) elegir(opciones.indexOf(opcion));
  }, { signal });
  lista.addEventListener('pointermove', (e) => {
    const opcion = e.target.closest('[role="option"]');
    if (opcion && opciones.indexOf(opcion) !== activa) marcarActiva(opciones.indexOf(opcion));
  }, { signal });
  lista.addEventListener('keydown', (e) => {
    const acciones = {
      ArrowDown: () => marcarActiva(activa + 1),
      ArrowUp: () => marcarActiva(activa - 1),
      Home: () => marcarActiva(0),
      End: () => marcarActiva(opciones.length - 1),
      Enter: () => elegir(activa),
      ' ': () => elegir(activa),
      Escape: () => cerrar(),
    };
    if (e.key === 'Tab') return cerrar({ enfocar: false });
    if (!acciones[e.key]) return;
    e.preventDefault();
    acciones[e.key]();
  }, { signal });

  // Tocar o hacer clic fuera lo cierra.
  document.addEventListener('pointerdown', (e) => {
    if (abierta() && !raiz.contains(e.target)) cerrar({ enfocar: false });
  }, { signal });

  return () => control.abort();
}
