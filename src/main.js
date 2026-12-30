/**
 * Punto de entrada de la web pública.
 * Carga estilos, obtiene el catálogo y arranca el router.
 */

import './estilos/base.css';
import './estilos/estructura.css';
import './estilos/componentes.css';

import { iniciarAvisoConsulta } from './js/componentes/aviso-consulta.js';
import { renderBarraAvisos } from './js/componentes/barra-avisos.js';
import { renderEncabezado } from './js/componentes/encabezado.js';
import { renderPie } from './js/componentes/pie.js';
import { iniciarRouter } from './js/router.js';
import { aplicarColores, aplicarColoresRecordados, recordarColores } from './js/servicios/apariencia.js';
import { obtenerCatalogoRapido, revisarAlVolver } from './js/servicios/catalogo.js';
import { iniciarMedicion } from './js/servicios/medicion.js';
import { atenderRegresoDePago } from './js/servicios/pagos.js';
import { iniciarAparicionDeFotos } from './js/utilidades/aparecer-fotos.js';

const contenedor = document.getElementById('contenido');

async function iniciar() {
  // Colores de la última visita mientras llegan los datos (evita un parpadeo).
  aplicarColoresRecordados();
  atenderRegresoDePago();
  iniciarMedicion();
  conectarAntes();
  iniciarAparicionDeFotos();
  compactarEncabezadoAlBajar();
  // En iPhone, Safari solo muestra el efecto "al apretar" (:active) si la
  // página escucha los toques: este aviso vacío alcanza.
  document.addEventListener('touchstart', () => {}, { passive: true });
  await cargar();
}

/** Encabezado con sombra y logo más chico cuando se baja por la página. */
function compactarEncabezadoAlBajar() {
  const encabezado = document.getElementById('encabezado');
  const revisar = () => encabezado.classList.toggle('encabezado--compacto', window.scrollY > 8);
  window.addEventListener('scroll', revisar, { passive: true });
  revisar();
}

/**
 * Abre la conexión con Supabase mientras se descarga el resto del código:
 * los datos y las fotos llegan antes.
 */
function conectarAntes() {
  const url = import.meta.env.VITE_SUPABASE_URL;
  if (!url) return;
  const enlace = document.createElement('link');
  enlace.rel = 'preconnect';
  enlace.href = new URL(url).origin;
  enlace.crossOrigin = '';
  document.head.append(enlace);
}

/** Carga el catálogo y arranca la web. Si falla, ofrece reintentar. */
async function cargar() {
  try {
    const catalogo = await obtenerCatalogoRapido((alDia) => actualizar(catalogo, alDia));
    aplicarColores(catalogo.ajustes);
    recordarColores(catalogo.ajustes);
    renderEncabezado(document.getElementById('encabezado'), catalogo);
    renderBarraAvisos(document.getElementById('encabezado'));
    iniciarAvisoConsulta();
    // Entrada escalonada de las tarjetas, solo al abrir la web (ver base.css).
    document.documentElement.classList.add('entrada-inicial');
    setTimeout(() => document.documentElement.classList.remove('entrada-inicial'), 1500);
    iniciarRouter({ contenedor, catalogo });
    revisarAlVolver((alDia) => actualizar(catalogo, alDia));
    // El pie aparece junto con el contenido: si se mostrara antes, al llegar
    // los productos saltaría hacia abajo.
    renderPie(document.getElementById('pie'), { conSobre: catalogo.sobre?.activa !== false });
  } catch (error) {
    console.error('No se pudo cargar el catálogo:', error);
    renderPie(document.getElementById('pie'));
    contenedor.innerHTML = `
      <section class="seccion contenedor vacio">
        <h1 class="seccion__titulo">No pudimos cargar el catálogo</h1>
        <p>Revisá tu conexión a internet y probá de nuevo.</p>
        <button type="button" class="boton" data-reintentar>Reintentar</button>
      </section>`;
    const boton = contenedor.querySelector('[data-reintentar]');
    boton.addEventListener('click', () => {
      boton.disabled = true;
      boton.textContent = 'Cargando…';
      cargar();
    });
  }
}

/**
 * Llegaron datos más nuevos que la copia guardada que se está mostrando:
 * se vuelve a dibujar la página actual (en la misma posición). Si cambió el
 * menú de categorías, se recarga la web entera.
 */
function actualizar(catalogo, alDia) {
  aplicarColores(alDia.ajustes);
  recordarColores(alDia.ajustes);
  if (JSON.stringify(alDia.categorias) !== JSON.stringify(catalogo.categorias)) {
    window.location.reload();
    return;
  }
  Object.assign(catalogo, alDia);
  window.dispatchEvent(new HashChangeEvent('hashchange'));
}

iniciar();
