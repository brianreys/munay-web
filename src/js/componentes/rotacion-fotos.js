/**
 * Rotación de fotos en las tarjetas de producto que tienen más de una foto
 * (las marcadas con `data-rotar`, ver tarjeta.js).
 *
 *  - Computadora (con mouse): al pasar el puntero se queda en la portada
 *    (con el zoom del CSS) y cada 3 segundos pasa a la foto siguiente.
 *    Al sacar el puntero vuelve a la portada.
 *  - Celular / tablet (táctil): de las tarjetas a la vista, cambia una por
 *    vez, en orden de lectura (arriba a la izquierda, arriba a la derecha,
 *    la de abajo…), como las vistas previas de Instagram: la pantalla queda
 *    tranquila y el ojo sigue el cambio. Cada 1,5 s le toca a la siguiente;
 *    al hacer scroll, la ronda sigue con las que quedan a la vista. Al salir
 *    de la pantalla, la tarjeta vuelve a la portada.
 * Si el teléfono tiene activado "reducir movimiento", en celular no rotan.
 */

import { prefiereMenosMovimiento } from '../utilidades/html.js';

const INTERVALO = 3000; // ms entre foto y foto con el puntero encima (computadora)
const TURNO = 1500; // ms entre el cambio de una tarjeta y el de la siguiente (celular)

/**
 * @param {HTMLElement} raiz  Contenedor de la vista con las grillas.
 * @returns {() => void} Función para detener todo al salir de la página.
 */
export function activarRotacionDeFotos(raiz) {
  const tarjetas = [...raiz.querySelectorAll('[data-rotar]')];
  if (!tarjetas.length) return () => {};

  const conMouse = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  if (conMouse) return rotarAlPasarElPuntero(tarjetas);
  return prefiereMenosMovimiento() ? () => {} : rotarAlaVista(tarjetas);
}

/* -------------------------------------------------------------------------- */
/* Computadora                                                                */
/* -------------------------------------------------------------------------- */

function rotarAlPasarElPuntero(tarjetas) {
  const control = new AbortController();
  const { signal } = control;
  const temporizadores = new Map();

  const empezar = (contenedor) => {
    if (temporizadores.has(contenedor)) return;
    cargarFotos(contenedor);
    let indice = 0;
    temporizadores.set(contenedor, setInterval(() => {
      indice = (indice + 1) % cantidadDeFotos(contenedor);
      mostrarFoto(contenedor, indice);
    }, INTERVALO));
  };

  const terminar = (contenedor) => {
    clearInterval(temporizadores.get(contenedor));
    temporizadores.delete(contenedor);
    mostrarFoto(contenedor, 0);
  };

  for (const contenedor of tarjetas) {
    const enlace = contenedor.closest('a') ?? contenedor;
    // También con teclado: al enfocar la tarjeta se comporta igual que el puntero.
    for (const evento of ['pointerenter', 'focus']) {
      enlace.addEventListener(evento, () => empezar(contenedor), { signal });
    }
    for (const evento of ['pointerleave', 'blur']) {
      enlace.addEventListener(evento, () => terminar(contenedor), { signal });
    }
  }

  return () => {
    control.abort();
    temporizadores.forEach((id) => clearInterval(id));
  };
}

/* -------------------------------------------------------------------------- */
/* Celular                                                                    */
/* -------------------------------------------------------------------------- */

function rotarAlaVista(tarjetas) {
  const visibles = new Set();
  const indices = new Map(); // tarjeta → foto que muestra
  let ultima = -1; // posición (en `tarjetas`) de la última que cambió

  // Un solo reloj: en cada turno cambia la siguiente tarjeta visible.
  const turno = () => {
    if (!visibles.size) return;
    const enOrden = tarjetas.filter((t) => visibles.has(t));
    const siguiente = enOrden.find((t) => tarjetas.indexOf(t) > ultima) ?? enOrden[0];
    ultima = tarjetas.indexOf(siguiente);
    const indice = ((indices.get(siguiente) ?? 0) + 1) % cantidadDeFotos(siguiente);
    indices.set(siguiente, indice);
    mostrarFoto(siguiente, indice);
  };
  const reloj = setInterval(turno, TURNO);

  // Las fotos se descargan un poco antes de que la tarjeta aparezca.
  const precarga = new IntersectionObserver((entradas) => {
    for (const entrada of entradas) {
      if (entrada.isIntersecting) cargarFotos(entrada.target);
    }
  }, { rootMargin: '200px 0px' });

  // Participa de la ronda solo mientras la foto se ve casi entera.
  const aLaVista = new IntersectionObserver((entradas) => {
    for (const { target, isIntersecting } of entradas) {
      if (isIntersecting) {
        visibles.add(target);
      } else if (visibles.delete(target)) {
        indices.delete(target);
        mostrarFoto(target, 0);
      }
    }
  }, { threshold: 0.6 });

  for (const contenedor of tarjetas) {
    precarga.observe(contenedor);
    aLaVista.observe(contenedor);
  }

  return () => {
    clearInterval(reloj);
    precarga.disconnect();
    aLaVista.disconnect();
    for (const contenedor of visibles) mostrarFoto(contenedor, 0);
  };
}

/* -------------------------------------------------------------------------- */
/* Auxiliares                                                                 */
/* -------------------------------------------------------------------------- */

function cantidadDeFotos(contenedor) {
  return contenedor.querySelectorAll('.tarjeta__foto').length;
}

/** Descarga las fotos extra la primera vez que hacen falta. */
function cargarFotos(contenedor) {
  contenedor.querySelectorAll('img[data-src]').forEach((img) => {
    img.src = img.dataset.src;
    img.removeAttribute('data-src');
  });
}

/** Muestra la foto número `indice` (0 = portada) con un fundido. */
function mostrarFoto(contenedor, indice) {
  contenedor.querySelectorAll('.tarjeta__foto').forEach((foto, i) => {
    foto.classList.toggle('tarjeta__foto--activa', i === indice && i > 0);
  });
  contenedor.dataset.fotoActual = indice;
}
