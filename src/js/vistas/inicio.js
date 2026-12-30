/**
 * Página de inicio: barra de avisos, carrusel, productos destacados, secciones inferiores,
 * "Sobre Munay" (se edita en el panel) y contacto.
 */

import { SITIO } from '../../config.js';
import { activarBarraAvisos, barraAvisosHtml } from '../componentes/barra-avisos.js';
import { crearCarrusel } from '../componentes/carrusel.js';
import { ICONOS } from '../componentes/iconos.js';
import { activarRotacionDeFotos } from '../componentes/rotacion-fotos.js';
import { seccionesHtml } from '../componentes/secciones.js';
import { sobreMunayHtml } from '../componentes/sobre-munay.js';
import { grillaHtml } from '../componentes/tarjeta.js';
import { tarjetasDeProductos } from '../servicios/catalogo.js';
import { ordenarProductos } from '../servicios/orden-productos.js';
import { enlaceWhatsapp } from '../utilidades/enlaces.js';

/** Cantidad máxima de productos en la Colección de la página de inicio. */
const PRODUCTOS_EN_INICIO = 8;

/**
 * Productos de la Colección de inicio: los marcados como "Destacado" en el
 * panel, en el orden de "Ordenar destacados". Si no hay ninguno, los más
 * nuevos, para que nunca quede vacía.
 */
export function productosDeInicio(productos, ordenDestacados) {
  const destacados = ordenarProductos(productos.filter((p) => p.destacado), ordenDestacados);
  const lista = destacados.length
    ? destacados
    : [...productos].sort((a, b) => (Date.parse(b.creadoEn ?? '') || b.orden) - (Date.parse(a.creadoEn ?? '') || a.orden));
  return lista.slice(0, PRODUCTOS_EN_INICIO);
}

/** @type {import('../router.js').Vista} */
export function vistaInicio({ contenedor, catalogo }) {
  const productos = productosDeInicio(catalogo.productos, catalogo.ordenDestacados);
  const hayMas = catalogo.productos.length > productos.length;

  contenedor.innerHTML = `
    ${barraAvisosHtml()}
    <section class="portada" aria-label="Novedades">
      <div class="carrusel" data-carrusel></div>
    </section>

    <section class="seccion contenedor seccion--coleccion" aria-labelledby="titulo-piezas">
      <header class="seccion__encabezado">
        <h2 id="titulo-piezas" class="sobretitulo sobretitulo--grande">Productos destacados</h2>
      </header>
      ${grillaHtml(tarjetasDeProductos(productos))}
      ${hayMas ? '<p class="seccion__accion"><a class="boton boton--contorno" href="#/productos">Ver más</a></p>' : ''}
    </section>

    ${seccionesHtml(catalogo.secciones, catalogo.estiloSecciones)}

    ${catalogo.sobre?.activa === false ? '' : sobreMunayHtml(catalogo.sobre)}

    <section id="contacto" class="contacto contenedor" aria-labelledby="titulo-contacto">
      <h2 id="titulo-contacto" class="seccion__titulo">¿Tenés alguna duda?</h2>
      <p>¡Escribime para ayudarte a elegir!</p>
      <div class="contacto__botones">
        <a class="boton" href="${enlaceWhatsapp('¡Hola! Quería hacer una consulta.')}" target="_blank" rel="noopener">
          ${ICONOS.whatsapp}<span>WhatsApp</span>
        </a>
        <a class="boton boton--contorno" href="${SITIO.instagram.mensajeDirecto}" target="_blank" rel="noopener">
          ${ICONOS.instagram}<span>Instagram</span>
        </a>
      </div>
    </section>
  `;

  const detenerCarrusel = crearCarrusel(
    contenedor.querySelector('[data-carrusel]'),
    catalogo.portada,
  );
  const detenerBarra = activarBarraAvisos(contenedor);
  const detenerRotacion = activarRotacionDeFotos(contenedor);

  return {
    titulo: `Munay · ${SITIO.lema}`,
    seccion: 'inicio',
    limpiar: () => {
      detenerCarrusel();
      detenerRotacion();
      detenerBarra();
    },
  };
}
