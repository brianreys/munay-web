/**
 * Medición: Google Analytics 4 y píxel de Meta.
 *
 * Sirve para saber de dónde llega la gente (Instagram, Google, anuncios), qué
 * piezas mira, cuáles agrega a su consulta y cuántas personas tocan WhatsApp.
 * El píxel de Meta, además, permite hacer anuncios para quien ya visitó la web.
 *
 * Los códigos van en `SITIO.medicion` (src/config.js). Si están vacíos, no se
 * carga nada. Solo se mide en el dominio real (no en las vistas previas de
 * prueba ni en la computadora de desarrollo), para no mezclar los números.
 *
 * Eventos que se envían (nombres estándar de cada plataforma):
 *  - página vista      → GA page_view          · Meta PageView
 *  - producto visto    → GA view_item          · Meta ViewContent
 *  - agregó a consulta → GA add_to_cart        · Meta AddToCart
 *  - tocó WhatsApp     → GA generate_lead      · Meta Contact
 *  - buscó             → GA search             · Meta Search
 *  - compartió         → GA share
 */

import { SITIO } from '../../config.js';

const { googleAnalytics = '', metaPixel = '', dominio = '' } = SITIO.medicion ?? {};

/** Solo en el dominio real (munaypiezas.com.ar o www.munaypiezas.com.ar). */
const enProduccion = typeof window !== 'undefined' && dominio !== ''
  && window.location.hostname.replace(/^www\./, '') === dominio;

const conGoogle = enProduccion && /^G-[A-Z0-9]+$/.test(googleAnalytics);
const conMeta = enProduccion && /^\d{6,20}$/.test(metaPixel);

let iniciada = false;

/** Carga los scripts de medición (una sola vez, al abrir la web). */
export function iniciarMedicion() {
  if (iniciada) return;
  iniciada = true;

  if (conGoogle) {
    window.dataLayer = window.dataLayer || [];
    window.gtag = function gtag() { window.dataLayer.push(arguments); }; // eslint-disable-line prefer-rest-params
    window.gtag('js', new Date());
    // Las páginas se informan a mano (la web cambia de página sin recargar)
    window.gtag('config', googleAnalytics, { send_page_view: false });
    cargarScript(`https://www.googletagmanager.com/gtag/js?id=${googleAnalytics}`);
  }

  if (conMeta) {
    /* Código base del píxel de Meta (la cola guarda los eventos hasta que carga) */
    const fbq = function fbq() {
      fbq.callMethod ? fbq.callMethod.apply(fbq, arguments) : fbq.queue.push(arguments); // eslint-disable-line prefer-rest-params
    };
    fbq.push = fbq;
    fbq.loaded = true;
    fbq.version = '2.0';
    fbq.queue = [];
    window.fbq = window.fbq || fbq;
    window._fbq = window._fbq || window.fbq;
    window.fbq('init', metaPixel);
    cargarScript('https://connect.facebook.net/en_US/fbevents.js');
  }

  // Cualquier botón o enlace de WhatsApp de la web cuenta como consulta
  document.addEventListener('click', (e) => {
    const enlace = e.target.closest?.('a[href*="wa.me/"]');
    if (enlace) medirConsultaWhatsapp(enlace.dataset.medirValor ? Number(enlace.dataset.medirValor) : null);
  }, true);
}

function cargarScript(src) {
  const script = document.createElement('script');
  script.async = true;
  script.src = src;
  document.head.appendChild(script);
}

const ga = (...args) => { if (conGoogle) window.gtag(...args); };
const meta = (...args) => { if (conMeta) window.fbq(...args); };

/** Página vista (con el # incluido: así se distinguen las páginas de la web). */
export function medirPagina(titulo) {
  ga('event', 'page_view', {
    page_title: titulo,
    page_location: window.location.href,
    page_path: window.location.pathname + window.location.hash,
  });
  meta('track', 'PageView');
}

const itemGa = (producto, variante, cantidad = 1) => ({
  item_id: producto.slug,
  item_name: producto.nombre,
  item_variant: producto.variantes.length > 1 ? variante.nombre : undefined,
  price: variante.precio,
  quantity: cantidad,
});

export function medirProductoVisto(producto, variante) {
  ga('event', 'view_item', { currency: 'ARS', value: variante.precio, items: [itemGa(producto, variante)] });
  meta('track', 'ViewContent', {
    content_ids: [producto.slug], content_name: producto.nombre, content_type: 'product', value: variante.precio, currency: 'ARS',
  });
}

export function medirAgregadoAConsulta(producto, variante, cantidad = 1) {
  const valor = variante.precio * cantidad;
  ga('event', 'add_to_cart', { currency: 'ARS', value: valor, items: [itemGa(producto, variante, cantidad)] });
  meta('track', 'AddToCart', {
    content_ids: [producto.slug], content_name: producto.nombre, content_type: 'product', value: valor, currency: 'ARS',
  });
}

/** @param {number|null} valor  total de lo consultado, si se conoce */
export function medirConsultaWhatsapp(valor = null) {
  const datos = valor ? { currency: 'ARS', value: valor } : {};
  ga('event', 'generate_lead', { ...datos, method: 'WhatsApp' });
  meta('track', 'Contact', datos);
}

export function medirBusqueda(texto) {
  if (!texto) return;
  ga('event', 'search', { search_term: texto });
  meta('track', 'Search', { search_string: texto });
}

export function medirCompartido(producto, metodo) {
  ga('event', 'share', { method: metodo, content_type: 'product', item_id: producto.slug });
}
