/**
 * Punto de entrada de la web pública.
 * Carga estilos, obtiene el catálogo y arranca el router.
 */

import './estilos/base.css';
import './estilos/estructura.css';
import './estilos/componentes.css';

import { iniciarAvisoConsulta } from './js/componentes/aviso-consulta.js';
import { renderEncabezado } from './js/componentes/encabezado.js';
import { renderPie } from './js/componentes/pie.js';
import { iniciarRouter } from './js/router.js';
import { aplicarColores, aplicarColoresRecordados, recordarColores } from './js/servicios/apariencia.js';
import { obtenerCatalogo } from './js/servicios/catalogo.js';

const contenedor = document.getElementById('contenido');

async function iniciar() {
  // Colores de la última visita mientras llegan los datos (evita un parpadeo).
  aplicarColoresRecordados();

  // El pie no depende de los datos: se muestra enseguida.
  renderPie(document.getElementById('pie'));

  await cargar();
}

/** Carga el catálogo y arranca la web. Si falla, ofrece reintentar. */
async function cargar() {
  try {
    const catalogo = await obtenerCatalogo();
    aplicarColores(catalogo.ajustes);
    recordarColores(catalogo.ajustes);
    renderEncabezado(document.getElementById('encabezado'), catalogo);
    iniciarAvisoConsulta();
    iniciarRouter({ contenedor, catalogo });
  } catch (error) {
    console.error('No se pudo cargar el catálogo:', error);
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

iniciar();
