/**
 * Router basado en el "hash" de la URL (#/productos, #/producto/x, ...).
 *
 * Por qué hash: funciona en cualquier hosting estático sin configuración
 * extra (Netlify, Vercel, GitHub Pages) y no requiere servidor.
 *
 * Cada vista recibe { contenedor, catalogo, parametros, anterior, estado, guardarEstado }
 * y devuelve: { titulo, seccion, limpiar? }
 * `limpiar` se ejecuta al salir de la vista (detener carrusel, listeners, etc.).
 *
 * Volver atrás: cada página visitada queda marcada en el historial del
 * navegador con un número. Al volver a una (botón "atrás"), se restauran su
 * posición en la página y el estado que la vista haya guardado (ej: los
 * filtros y el orden del catálogo). Al entrar de nuevo por un enlace, arranca
 * de cero, arriba de todo.
 */

import { actualizarEncabezado } from './componentes/encabezado.js';
import { vistaArrepentimiento } from './vistas/arrepentimiento.js';
import { vistaBusqueda } from './vistas/busqueda.js';
import { vistaCatalogo } from './vistas/catalogo.js';
import { vistaComprar } from './vistas/comprar.js';
import { vistaConsulta } from './vistas/consulta.js';
import { vistaInicio } from './vistas/inicio.js';
import { vistaNoEncontrado } from './vistas/no-encontrado.js';
import { vistaPedido } from './vistas/pedido.js';
import { fotoPrincipalVisible, vistaProducto } from './vistas/producto.js';
import { vistaTerminos } from './vistas/terminos.js';
import { prefiereMenosMovimiento } from './utilidades/html.js';
import { medirPagina } from './servicios/medicion.js';

/**
 * @typedef {Object} ContextoVista
 * @property {HTMLElement} contenedor
 * @property {Object} catalogo
 * @property {string[]} parametros
 * @property {string|null} anterior        hash de la página anterior (ej: '#/productos/collares')
 * @property {Object|null} estado          lo que la vista guardó la última vez que se mostró esta entrada
 * @property {(estado: Object) => void} guardarEstado
 *
 * @typedef {(contexto: ContextoVista)
 *   => { titulo: string, seccion: string|null, limpiar?: () => void }} Vista
 */

const SEGMENTO = '([\\w-]+)';

/** Tabla de rutas. `ancla` = id de sección a la que se desplaza la página. */
const RUTAS = [
  { patron: /^$/, vista: vistaInicio },
  { patron: new RegExp(`^productos(?:/${SEGMENTO})?(?:/${SEGMENTO})?$`), vista: vistaCatalogo },
  { patron: new RegExp(`^producto/${SEGMENTO}(?:/${SEGMENTO})?$`), vista: vistaProducto },
  { patron: /^sobre-munay$/, vista: vistaInicio, ancla: 'sobre-munay' },
  { patron: /^contacto$/, vista: vistaInicio, ancla: 'contacto' },
  { patron: /^buscar\/(.+)$/, vista: vistaBusqueda },
  { patron: /^(?:consulta|carrito)$/, vista: vistaConsulta },
  { patron: /^arrepentimiento$/, vista: vistaArrepentimiento },
  { patron: /^terminos$/, vista: vistaTerminos },
  { patron: /^comprar$/, vista: vistaComprar },
  { patron: new RegExp(`^pedido/${SEGMENTO}$`), vista: vistaPedido },
];

/**
 * @param {{ contenedor: HTMLElement, catalogo: Object }} opciones
 */
export function iniciarRouter({ contenedor, catalogo }) {
  let limpiarVistaAnterior = null;
  let esPrimeraCarga = true;
  let entradaActual = null; // número de la entrada del historial que se está mostrando
  let hashAnterior = null;
  let vistaMostrada = null; // para no hacer el fundido dentro de una misma página
  /** Por entrada del historial: { posicion, estado }. */
  const memoria = new Map();

  // La posición al volver la maneja el router (el navegador la restauraría
  // antes de que se dibuje la vista, y quedaría en cualquier lado).
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';

  function navegar() {
    const hash = window.location.hash;

    // Los anclas comunes (ej: "#contenido" del enlace de accesibilidad) no son rutas.
    if (hash && !hash.startsWith('#/')) return;

    // Al salir, se anota dónde estaba la página que se deja (todavía no se movió).
    if (entradaActual !== null) {
      memoria.set(entradaActual, { ...memoria.get(entradaActual), posicion: window.scrollY });
    }

    // Entrada nueva (se llegó por un enlace) o una ya visitada (atrás / adelante).
    let entrada = history.state?.entrada;
    const visitada = entrada != null && memoria.has(entrada);
    if (entrada == null) {
      entrada = Date.now();
      history.replaceState({ ...history.state, entrada }, '');
    }
    entradaActual = entrada;
    const recordado = visitada ? memoria.get(entrada) : null;

    const ruta = hash.slice(2).replace(/\/$/, '');
    const coincidencia = RUTAS.map((r) => ({ ...r, resultado: r.patron.exec(ruta) })).find(
      (r) => r.resultado,
    );

    const anterior = hashAnterior;
    hashAnterior = hash || '#/';
    const vistaNueva = coincidencia?.vista ?? vistaNoEncontrado;
    // Cambiar de categoría (o redibujar la misma página) no es cambiar de
    // página: la grilla cambia directo, sin fundir toda la pantalla.
    const mismaPagina = vistaNueva === vistaMostrada && vistaNueva !== vistaProducto;
    vistaMostrada = vistaNueva;

    const dibujar = () => {
      limpiarVistaAnterior?.();
      const vista = coincidencia?.vista ?? vistaNoEncontrado;
      const parametros = coincidencia ? coincidencia.resultado.slice(1) : [];
      const { titulo, seccion, limpiar } = vista({
        contenedor,
        catalogo,
        parametros,
        anterior,
        estado: recordado?.estado ?? null,
        guardarEstado: (estado) => memoria.set(entrada, { ...memoria.get(entrada), estado }),
      });

      limpiarVistaAnterior = limpiar ?? null;
      document.title = titulo;
      medirPagina(titulo);
      actualizarEncabezado(coincidencia?.ancla ?? seccion);
      if (recordado?.posicion != null) window.scrollTo({ top: recordado.posicion });
      else posicionar(coincidencia?.ancla);
      if (!memoria.has(entrada)) memoria.set(entrada, {});

      // Mover el foco al contenido ayuda a lectores de pantalla tras navegar.
      if (!esPrimeraCarga) contenedor.focus({ preventScroll: true });
    };

    if (esPrimeraCarga || mismaPagina) dibujar();
    else conTransicion(dibujar, anterior);
    esPrimeraCarga = false;
  }

  window.addEventListener('hashchange', navegar);
  navegar();
}

function posicionar(ancla) {
  const destino = ancla && document.getElementById(ancla);
  if (destino) destino.scrollIntoView({ behavior: 'smooth' });
  else window.scrollTo({ top: 0 });
}

/* -------------------------------------------------------------------------- */
/* Transiciones entre páginas                                                 */
/* -------------------------------------------------------------------------- */

/**
 * Cambio de página con la función nativa del navegador ("View Transitions"):
 * la página que se va se funde con la que llega. Si se entró a un producto
 * desde su tarjeta, la foto de la tarjeta crece hasta ser la foto del
 * detalle; al volver, hace el camino inverso. Los navegadores que no la
 * tienen (o con "reducir movimiento") cambian de página directo, como antes.
 * Los estilos están en estilos/base.css (::view-transition-*).
 */
const NOMBRE_FOTO = 'foto-producto';
let fotoTocada = null; // foto de la tarjeta que se tocó para entrar al producto

// Se anota la foto de la tarjeta tocada (antes de que cambie la dirección).
document.addEventListener('click', (evento) => {
  const enlace = evento.target.closest?.('a.tarjeta__enlace');
  fotoTocada = enlace ? fotoVisible(enlace) : null;
}, true);

function conTransicion(dibujar, anterior) {
  if (!document.startViewTransition || prefiereMenosMovimiento()) {
    dibujar();
    return;
  }

  // Ida: la foto de la tarjeta tocada es la que "viaja".
  const origen = fotoTocada?.isConnected ? fotoTocada : null;
  fotoTocada = null;
  if (origen) origen.style.viewTransitionName = NOMBRE_FOTO;
  // Mientras la foto viaja, las flechas y el "1 / 2" de la galería esperan
  // ocultos; aparecen con un fundido cuando la foto llega (ver componentes.css).
  const raiz = document.documentElement;
  if (origen) raiz.classList.add('foto-viajando');

  let destino = null;
  const transicion = document.startViewTransition(() => {
    if (origen) origen.style.viewTransitionName = '';
    dibujar();
    destino = origen
      ? fotoPrincipalVisible()
      : fotoDeTarjetaQueVuelve(anterior);
    if (destino) destino.style.viewTransitionName = NOMBRE_FOTO;
  });
  transicion.finished.finally(() => {
    if (destino) destino.style.viewTransitionName = '';
    raiz.classList.remove('foto-viajando');
  });
}

/** Vuelta desde un producto: la foto de su tarjeta en la página que llega. */
function fotoDeTarjetaQueVuelve(anterior) {
  if (!anterior?.startsWith('#/producto/')) return null;
  const detalle = document.querySelector('[data-foto-principal]');
  if (detalle) return null; // de un producto a otro: solo el fundido
  const enlace = [...document.querySelectorAll('a.tarjeta__enlace')]
    .find((a) => a.getAttribute('href') === anterior);
  // Solo si la tarjeta quedó a la vista (si no, la foto volaría fuera de pantalla).
  if (!enlace) return null;
  const caja = enlace.getBoundingClientRect();
  return caja.bottom > 0 && caja.top < window.innerHeight ? fotoVisible(enlace) : null;
}

/** La foto que se está viendo en una tarjeta (la portada o la que rotó). */
function fotoVisible(enlace) {
  return enlace.querySelector('.tarjeta__foto--activa') ?? enlace.querySelector('.tarjeta__foto:not(.tarjeta__foto--extra)');
}
