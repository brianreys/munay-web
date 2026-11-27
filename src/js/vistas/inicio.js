/**
 * Página de inicio: carrusel, productos, secciones inferiores, "Sobre Munay" y contacto.
 */

import { SITIO, SOBRE_MUNAY } from '../../config.js';
import { crearCarrusel } from '../componentes/carrusel.js';
import { filtrosHtml } from '../componentes/filtros.js';
import { ICONOS } from '../componentes/iconos.js';
import { activarRotacionDeFotos } from '../componentes/rotacion-fotos.js';
import { seccionesHtml } from '../componentes/secciones.js';
import { grillaHtml } from '../componentes/tarjeta.js';
import { tarjetasDeProductos } from '../servicios/catalogo.js';
import { enlaceWhatsapp } from '../utilidades/enlaces.js';

/** Cantidad máxima de productos en la Colección de la página de inicio. */
const PRODUCTOS_EN_INICIO = 8;

/**
 * Productos de la Colección de inicio: los marcados como "Destacado" en el
 * panel. Si no hay ninguno, los más nuevos, para que nunca quede vacía.
 */
function productosDeInicio(productos) {
  const destacados = productos.filter((p) => p.destacado);
  const lista = destacados.length
    ? destacados
    : [...productos].sort((a, b) => (Date.parse(b.creadoEn ?? '') || b.orden) - (Date.parse(a.creadoEn ?? '') || a.orden));
  return lista.slice(0, PRODUCTOS_EN_INICIO);
}

/** @type {import('../router.js').Vista} */
export function vistaInicio({ contenedor, catalogo }) {
  const productos = productosDeInicio(catalogo.productos);
  const hayMas = catalogo.productos.length > productos.length;

  contenedor.innerHTML = `
    <section class="portada" aria-label="Novedades">
      <div class="carrusel" data-carrusel></div>
    </section>

    <section class="seccion contenedor seccion--coleccion" aria-labelledby="titulo-piezas">
      <header class="seccion__encabezado">
        <h2 id="titulo-piezas" class="sobretitulo sobretitulo--grande">Colección</h2>
      </header>
      ${filtrosHtml(catalogo)}
      ${grillaHtml(tarjetasDeProductos(productos))}
      ${hayMas ? '<p class="seccion__accion"><a class="boton boton--contorno" href="#/productos">Ver todo el catálogo</a></p>' : ''}
    </section>

    ${seccionesHtml(catalogo.secciones)}

    <section id="sobre-munay" class="sobre" aria-labelledby="titulo-sobre">
      <div class="sobre__contenido contenedor">
        <p class="sobretitulo">Nuestra historia</p>
        <h2 id="titulo-sobre" class="seccion__titulo">${SOBRE_MUNAY.titulo}</h2>
        ${SOBRE_MUNAY.parrafos.map((p) => `<p>${p}</p>`).join('')}
      </div>
    </section>

    <section id="contacto" class="contacto contenedor" aria-labelledby="titulo-contacto">
      <h2 id="titulo-contacto" class="seccion__titulo">¿Te gustó alguna pieza?</h2>
      <p>Escribinos y te ayudamos con tu pedido. ${SITIO.envios.titulo.toLowerCase()}.</p>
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
  const detenerRotacion = activarRotacionDeFotos(contenedor);

  return {
    titulo: `Munay · ${SITIO.lema}`,
    seccion: 'inicio',
    limpiar: () => {
      detenerCarrusel();
      detenerRotacion();
    },
  };
}
