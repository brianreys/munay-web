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
import { vistaBusqueda } from './vistas/busqueda.js';
import { vistaCatalogo } from './vistas/catalogo.js';
import { vistaConsulta } from './vistas/consulta.js';
import { vistaInicio } from './vistas/inicio.js';
import { vistaNoEncontrado } from './vistas/no-encontrado.js';
import { vistaProducto } from './vistas/producto.js';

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
  { patron: /^consulta$/, vista: vistaConsulta },
];

/**
 * @param {{ contenedor: HTMLElement, catalogo: Object }} opciones
 */
export function iniciarRouter({ contenedor, catalogo }) {
  let limpiarVistaAnterior = null;
  let esPrimeraCarga = true;
  let entradaActual = null; // número de la entrada del historial que se está mostrando
  let hashAnterior = null;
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

    limpiarVistaAnterior?.();
    const vista = coincidencia?.vista ?? vistaNoEncontrado;
    const parametros = coincidencia ? coincidencia.resultado.slice(1) : [];
    const { titulo, seccion, limpiar } = vista({
      contenedor,
      catalogo,
      parametros,
      anterior: hashAnterior,
      estado: recordado?.estado ?? null,
      guardarEstado: (estado) => memoria.set(entrada, { ...memoria.get(entrada), estado }),
    });
    hashAnterior = hash || '#/';

    limpiarVistaAnterior = limpiar ?? null;
    document.title = titulo;
    actualizarEncabezado(coincidencia?.ancla ?? seccion);
    if (recordado?.posicion != null) window.scrollTo({ top: recordado.posicion });
    else posicionar(coincidencia?.ancla);
    if (!memoria.has(entrada)) memoria.set(entrada, {});

    // Mover el foco al contenido ayuda a lectores de pantalla tras navegar.
    if (!esPrimeraCarga) contenedor.focus({ preventScroll: true });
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
