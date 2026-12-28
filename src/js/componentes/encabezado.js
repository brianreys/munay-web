/**
 * Encabezado con logo y menú de navegación.
 *
 * El menú de "Productos" se arma a partir de las categorías del catálogo
 * (una categoría nueva cargada en la base aparece sola en el menú) y se
 * despliega por niveles, solo al tocar cada uno:
 *
 *   Productos ▾            → muestra las categorías
 *     Collares ▾           → muestra sus subcategorías
 *       Ver todos / Escallas / Donas / Mil vueltas
 *     Dijes                → (sin subcategorías: es un enlace directo)
 *
 * Funciona igual en computadora (panel flotante) y en celular (dentro del
 * menú hamburguesa). Los desplegables usan botones con `aria-expanded`
 * y el atributo `hidden`, así también son accesibles por teclado.
 */

import { RUTA_LISTA } from '../servicios/pagos.js';
import { SITIO } from '../../config.js';
import { categoriasPrincipales, subcategorias } from '../servicios/catalogo.js';
import { rutaCategoria } from '../utilidades/enlaces.js';
import { esc } from '../utilidades/html.js';
import { ICONOS } from './iconos.js';

/**
 * Dibuja el encabezado y conecta el botón de menú (celular) y los desplegables.
 * @param {HTMLElement} elemento
 * @param {Object} catalogo
 */
export function renderEncabezado(elemento, catalogo) {
  elemento.innerHTML = `
    <div class="encabezado__barra contenedor">
      <button class="encabezado__boton-menu" type="button" aria-expanded="false"
              aria-controls="navegacion" aria-label="Abrir menú">
        <span class="hamburguesa" aria-hidden="true"></span>
      </button>

      <a href="#/" class="logo" aria-label="Munay, ir al inicio">munay.</a>

      <form class="buscador" role="search" data-buscador>
        <label class="visualmente-oculto" for="buscador-productos">Buscar productos</label>
        <input class="buscador__campo" id="buscador-productos" type="search" name="q"
               placeholder="Buscar" autocomplete="off" />
        <button class="buscador__boton" type="submit" aria-label="Buscar">${ICONOS.lupa}</button>
      </form>

      <div class="encabezado__iconos">
        <button type="button" class="encabezado__social encabezado__buscar" data-abrir-busqueda aria-label="Buscar productos">${ICONOS.lupa}</button>
        <a href="${RUTA_LISTA}" class="encabezado__social encabezado__consulta" data-enlace-consulta hidden>
          ${ICONOS.bolsa}<span class="encabezado__contador" data-contador-consulta>0</span>
        </a>
        <a href="${SITIO.instagram.url}" class="encabezado__social" target="_blank" rel="noopener"
           aria-label="Instagram de Munay (se abre en otra pestaña)">${ICONOS.instagram}</a>
      </div>
    </div>

    <nav id="navegacion" class="navegacion" aria-label="Principal">
      <form class="buscador buscador--menu" role="search" data-buscador>
        <label class="visualmente-oculto" for="buscador-menu">Buscar productos</label>
        <input class="buscador__campo" id="buscador-menu" type="search" name="q"
               placeholder="Buscar productos" autocomplete="off" enterkeyhint="search" />
        <button class="buscador__boton" type="submit" aria-label="Buscar">${ICONOS.lupa}</button>
      </form>
      <ul class="navegacion__lista">
        <li><a href="#/" data-seccion="inicio">Inicio</a></li>
        <li class="navegacion__item-submenu">
          ${botonDesplegable('submenu-productos', 'Productos', 'navegacion__desplegar', 'data-seccion="productos"')}
          <ul class="submenu" id="submenu-productos" hidden>
            <li><a class="submenu__ver-todo" href="#/productos">Ver todos los productos</a></li>
            ${categoriasPrincipales(catalogo).map((cat) => itemCategoria(catalogo, cat)).join('')}
          </ul>
        </li>
        <li><a href="#/contacto" data-seccion="contacto">Contacto</a></li>
      </ul>
    </nav>
  `;

  conectarMenuCelular(elemento);
  conectarDesplegables(elemento);
  conectarBuscador(elemento);
}

/**
 * Buscadores de productos: el del encabezado (escritorio) y el de arriba del
 * menú lateral (celular, que también se abre con la lupa). Llevan a #/buscar/<texto>.
 */
function conectarBuscador(encabezado) {
  for (const formulario of encabezado.querySelectorAll('[data-buscador]')) {
    formulario.addEventListener('submit', (evento) => {
      evento.preventDefault();
      const campo = formulario.elements.q;
      const texto = campo.value.trim();
      if (!texto) return;
      campo.blur(); // en el celular baja el teclado
      encabezado.dispatchEvent(new CustomEvent('cerrar-menu'));
      window.location.hash = `#/buscar/${encodeURIComponent(texto)}`;
    });
  }

  // Lupa del celular: abre el menú con el cursor en el buscador.
  encabezado.querySelector('[data-abrir-busqueda]').addEventListener('click', () => {
    encabezado.dispatchEvent(new CustomEvent('abrir-menu'));
    encabezado.querySelector('#buscador-menu').focus();
  });
}

/* -------------------------------------------------------------------------- */
/* HTML                                                                       */
/* -------------------------------------------------------------------------- */

/** Botón que abre/cierra el bloque con id `idControlado`. */
function botonDesplegable(idControlado, texto, clase, atributosExtra = '') {
  return `
    <button type="button" class="${clase}" data-desplegar aria-expanded="false"
            aria-controls="${idControlado}" ${atributosExtra}>
      <span>${esc(texto)}</span>${ICONOS.flechaAbajo}
    </button>`;
}

/** Categoría del submenú: desplegable si tiene subcategorías, enlace si no. */
function itemCategoria(catalogo, categoria) {
  const hijos = subcategorias(catalogo, categoria.id);

  if (!hijos.length) {
    return `<li><a class="submenu__categoria" href="${rutaCategoria(categoria)}">${esc(categoria.nombre)}</a></li>`;
  }

  const idHijos = `submenu-${categoria.id}`;
  return `
    <li>
      ${botonDesplegable(idHijos, categoria.nombre, 'submenu__categoria')}
      <ul class="submenu__hijos" id="${idHijos}" hidden>
        <li><a href="${rutaCategoria(categoria)}">Ver todos</a></li>
        ${hijos.map((hijo) => `<li><a href="${rutaCategoria(hijo)}">${esc(hijo.nombre)}</a></li>`).join('')}
      </ul>
    </li>`;
}

/* -------------------------------------------------------------------------- */
/* Comportamiento                                                             */
/* -------------------------------------------------------------------------- */

function conectarMenuCelular(encabezado) {
  const boton = encabezado.querySelector('.encabezado__boton-menu');
  const marcar = (abierto) => {
    encabezado.classList.toggle('esta-abierto', abierto);
    boton.setAttribute('aria-expanded', String(abierto));
    boton.setAttribute('aria-label', abierto ? 'Cerrar menú' : 'Abrir menú');
    if (!abierto) cerrarDesplegables(encabezado);
  };
  boton.addEventListener('click', () => marcar(!encabezado.classList.contains('esta-abierto')));
  encabezado.addEventListener('abrir-menu', () => marcar(true));
  encabezado.addEventListener('cerrar-menu', () => marcar(false));

  // El menú lateral se cierra al tocar el fondo oscurecido (o cualquier cosa
  // fuera del menú) y con Escape.
  document.addEventListener('click', (evento) => {
    if (!encabezado.classList.contains('esta-abierto')) return;
    if (evento.target.closest('.navegacion, .encabezado__boton-menu, [data-abrir-busqueda]')) return;
    marcar(false);
  });
  document.addEventListener('keydown', (evento) => {
    if (evento.key === 'Escape' && encabezado.classList.contains('esta-abierto')) {
      marcar(false);
      boton.focus();
    }
  });

  deslizarParaCerrar(encabezado.querySelector('.navegacion'), () => marcar(false));
}

/**
 * Menú lateral: deslizándolo con el dedo hacia la izquierda, sigue al dedo y
 * se cierra (si se lo suelta antes de la mitad del recorrido mínimo, vuelve).
 * Si el gesto es más vertical que horizontal, es scroll del menú: no se toca.
 */
function deslizarParaCerrar(menu, cerrar) {
  const DISTANCIA = 70; // px hacia la izquierda para cerrar
  let inicio = null; // { x, y, horizontal }

  menu.addEventListener('touchstart', (e) => {
    const toque = e.touches[0];
    inicio = { x: toque.clientX, y: toque.clientY, horizontal: null };
  }, { passive: true });

  menu.addEventListener('touchmove', (e) => {
    if (!inicio) return;
    const toque = e.touches[0];
    const dx = toque.clientX - inicio.x;
    const dy = toque.clientY - inicio.y;
    // Se decide la dirección del gesto con los primeros píxeles.
    if (inicio.horizontal === null && Math.abs(dx) + Math.abs(dy) > 8) {
      inicio.horizontal = Math.abs(dx) > Math.abs(dy);
    }
    if (!inicio.horizontal) return;
    menu.style.transition = 'none';
    menu.style.transform = `translateX(${Math.min(0, dx)}px)`;
  }, { passive: true });

  const soltar = (e) => {
    if (!inicio) return;
    const dx = (e.changedTouches[0]?.clientX ?? inicio.x) - inicio.x;
    const horizontal = inicio.horizontal;
    inicio = null;
    // Vuelve a manejarlo el CSS: se cierra deslizándose o vuelve a su lugar.
    menu.style.transition = '';
    menu.style.transform = '';
    if (horizontal && dx < -DISTANCIA) cerrar();
  };
  menu.addEventListener('touchend', soltar);
  menu.addEventListener('touchcancel', soltar);
}

function conectarDesplegables(encabezado) {
  encabezado.addEventListener('click', (evento) => {
    const boton = evento.target.closest('[data-desplegar]');
    if (!boton) return;

    const abrir = boton.getAttribute('aria-expanded') !== 'true';

    // Acordeón: al abrir un nivel se cierran sus "hermanos" (otra categoría abierta).
    const lista = boton.closest('li').parentElement;
    for (const hermano of lista.querySelectorAll(':scope > li > [data-desplegar]')) {
      if (hermano !== boton) alternar(hermano, false);
    }
    alternar(boton, abrir);
  });

  // Cerrar al tocar fuera del menú o al presionar Escape.
  document.addEventListener('click', (evento) => {
    if (!evento.target.closest('.navegacion__item-submenu')) cerrarDesplegables(encabezado);
  });
  document.addEventListener('keydown', (evento) => {
    if (evento.key !== 'Escape') return;
    const productos = encabezado.querySelector('.navegacion__desplegar');
    if (productos.getAttribute('aria-expanded') === 'true') {
      cerrarDesplegables(encabezado);
      productos.focus();
    }
  });
}

/**
 * Abre o cierra un desplegable. Al cerrarlo, también cierra los niveles
 * internos para que la próxima vez arranque plegado.
 */
function alternar(boton, abrir) {
  const bloque = document.getElementById(boton.getAttribute('aria-controls'));
  boton.setAttribute('aria-expanded', String(abrir));
  bloque.hidden = !abrir;
  if (!abrir) {
    for (const interno of bloque.querySelectorAll('[data-desplegar]')) alternar(interno, false);
  }
}

function cerrarDesplegables(encabezado) {
  for (const boton of encabezado.querySelectorAll('.navegacion__desplegar')) alternar(boton, false);
}

/**
 * Marca la sección activa en el menú y cierra menú y desplegables.
 * La llama el router en cada cambio de página.
 * @param {string} seccion  'inicio' | 'productos' | 'sobre-munay' | 'contacto'
 */
export function actualizarEncabezado(seccion) {
  const encabezado = document.getElementById('encabezado');
  encabezado.classList.remove('esta-abierto');
  encabezado.querySelector('.encabezado__boton-menu')?.setAttribute('aria-expanded', 'false');
  cerrarDesplegables(encabezado);

  for (const enlace of encabezado.querySelectorAll('[data-seccion]')) {
    if (enlace.dataset.seccion === seccion) enlace.setAttribute('aria-current', 'page');
    else enlace.removeAttribute('aria-current');
  }
}
