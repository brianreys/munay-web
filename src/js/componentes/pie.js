/**
 * Pie de página: marca, navegación, medios de pago, contacto y formas de envío.
 */

import { SITIO } from '../../config.js';
import { PAGOS_ACTIVOS } from '../servicios/pagos.js';
import { enlaceWhatsapp } from '../utilidades/enlaces.js';
import { ICONOS } from './iconos.js';

/**
 * @param {HTMLElement} elemento
 * @param {{ conSobre?: boolean }} [opciones]  conSobre: false si "Sobre Munay" está desactivada
 */
export function renderPie(elemento, { conSobre = true } = {}) {
  const anio = new Date().getFullYear();

  elemento.innerHTML = `
    <div class="pie__columnas contenedor">
      <div class="pie__marca">
        <a href="#/" class="logo logo--pie">munay.</a>
        <p>${SITIO.lema}</p>
      </div>

      <nav aria-label="Pie de página">
        <h2 class="pie__titulo">Navegación</h2>
        <ul class="pie__lista">
          <li><a href="#/">Inicio</a></li>
          <li><a href="#/productos">Productos</a></li>
          ${conSobre ? '<li><a href="#/sobre-munay">Sobre Munay</a></li>' : ''}
        </ul>
      </nav>

      <div>
        <h2 class="pie__titulo">Medios de pago</h2>
        <ul class="pie__lista">
          <li class="pie__contacto">${ICONOS.mercadoPago}<span>Mercado Pago</span></li>
          <li class="pie__contacto">${ICONOS.transferencia}<span>Transferencia</span></li>
          <li class="pie__contacto">${ICONOS.billete}<span>Efectivo en Tandil</span></li>
        </ul>
      </div>

      <div>
        <h2 class="pie__titulo">Contacto</h2>
        <ul class="pie__lista">
          <li>
            <a href="${SITIO.instagram.url}" target="_blank" rel="noopener" class="pie__contacto">
              ${ICONOS.instagram}<span>@${SITIO.instagram.usuario}</span>
            </a>
          </li>
          <li>
            <a href="${enlaceWhatsapp()}" target="_blank" rel="noopener" class="pie__contacto">
              ${ICONOS.whatsapp}<span>${SITIO.whatsapp.visible}</span>
            </a>
          </li>
          <li>
            <a href="mailto:${SITIO.titular.email}" class="pie__contacto">
              ${ICONOS.email}<span>${SITIO.titular.email}</span>
            </a>
          </li>
        </ul>
      </div>

      <div>
        <h2 class="pie__titulo">Formas de envío</h2>
        <ul class="pie__lista">
          <li><img class="pie__correo" src="${import.meta.env.BASE_URL}logos/correo-argentino.svg" alt="Correo Argentino" width="122" height="48" loading="lazy" /></li>
          <li class="pie__contacto">${ICONOS.ubicacion}<span>Retiros en Tandil</span></li>
        </ul>
      </div>
    </div>

    ${PAGOS_ACTIVOS ? `
    <p class="pie__compra contenedor">
      <a href="#/arrepentimiento">Botón de arrepentimiento</a>
      <a href="#/terminos">Términos de compra</a>
    </p>` : ''}

    <p class="pie__legal">© ${anio} Munay · Todos los derechos reservados</p>
  `;
}
