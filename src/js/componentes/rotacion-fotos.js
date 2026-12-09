/**
 * Rotación de fotos en las tarjetas de producto que tienen más de una foto
 * (las marcadas con `data-rotar`, ver tarjeta.js).
 *
 *  - Computadora (con mouse): al pasar el puntero se queda en la portada
 *    (con el zoom del CSS) y cada 3 segundos pasa a la foto siguiente.
 *    Al sacar el puntero vuelve a la portada.
 *  - Celular / tablet (táctil): mientras la tarjeta está a la vista, cada
 *    3 segundos pasa a la foto siguiente (lo habitual en tiendas: entre 3 y
 *    5 s, para llegar a mirar cada foto). Las tarjetas arrancan un poco
 *    desfasadas para que no cambien todas juntas. Al salir de la pantalla
 *    vuelve a la portada.
 * Si el teléfono tiene activado "reducir movimiento", en celular no rotan.
 */

import { prefiereMenosMovimiento } from '../utilidades/html.js';

const INTERVALO = 3000; // ms entre foto y foto (puntero en computadora, o a la vista en celular)
const DESFASE = 700; // ms de diferencia entre tarjetas vecinas, en celular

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
  const temporizadores = new Map(); // tarjeta → { espera, intervalo }

  const empezar = (contenedor) => {
    if (temporizadores.has(contenedor)) return;
    let indice = 0;
    const avanzar = () => {
      indice = (indice + 1) % cantidadDeFotos(contenedor);
      mostrarFoto(contenedor, indice);
    };
    // Primer cambio un poco desfasado según la posición en la grilla.
    const posicion = tarjetas.indexOf(contenedor);
    const reloj = { intervalo: null };
    reloj.espera = setTimeout(() => {
      avanzar();
      reloj.intervalo = setInterval(avanzar, INTERVALO);
    }, INTERVALO + (posicion % 4) * DESFASE);
    temporizadores.set(contenedor, reloj);
  };

  const terminar = (contenedor) => {
    const reloj = temporizadores.get(contenedor);
    if (!reloj) return;
    clearTimeout(reloj.espera);
    clearInterval(reloj.intervalo);
    temporizadores.delete(contenedor);
    mostrarFoto(contenedor, 0);
  };

  // Las fotos se descargan un poco antes de que la tarjeta aparezca.
  const precarga = new IntersectionObserver((entradas) => {
    for (const entrada of entradas) {
      if (entrada.isIntersecting) cargarFotos(entrada.target);
    }
  }, { rootMargin: '200px 0px' });

  // Rota solo mientras la foto se ve casi entera.
  const aLaVista = new IntersectionObserver((entradas) => {
    for (const entrada of entradas) {
      if (entrada.isIntersecting) empezar(entrada.target);
      else terminar(entrada.target);
    }
  }, { threshold: 0.6 });

  for (const contenedor of tarjetas) {
    precarga.observe(contenedor);
    aLaVista.observe(contenedor);
  }

  return () => {
    precarga.disconnect();
    aLaVista.disconnect();
    [...temporizadores.keys()].forEach(terminar);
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
