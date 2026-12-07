/**
 * Texto con formato (negrita, cursiva, subrayado, alineación y listas) que se
 * escribe en el panel: descripción de los productos y "Sobre Munay".
 *
 * Se guarda como HTML, pero SOLO con estas etiquetas y la alineación. Todo lo
 * demás se descarta al guardar y otra vez al mostrar, así un texto pegado de
 * otro lado (o escrito a mano en la base) no puede romper la página ni meter
 * código.
 *
 * Los textos viejos (sin formato) siguen funcionando: cada renglón se muestra
 * como un párrafo, igual que antes.
 */

import { esc } from './html.js';

/** Etiqueta permitida → etiqueta con la que se guarda. */
const ETIQUETAS = {
  P: 'p',
  DIV: 'p',
  BR: 'br',
  B: 'strong',
  STRONG: 'strong',
  I: 'em',
  EM: 'em',
  U: 'u',
  UL: 'ul',
  OL: 'ol',
  LI: 'li',
};

const BLOQUES = new Set(['p', 'li']);
const ALINEACIONES = new Set(['left', 'center', 'right', 'justify']);

/** ¿El texto ya tiene formato (HTML) o es texto plano de antes? */
export function tieneFormato(texto = '') {
  return /<(p|div|br|strong|b|em|i|u|ul|ol|li)\b/i.test(texto);
}

/**
 * Deja solo las etiquetas permitidas.
 * @param {string} html
 * @returns {string}
 */
export function limpiarHtml(html = '') {
  const plantilla = document.createElement('template');
  plantilla.innerHTML = html;
  const resultado = convertir(plantilla.content).trim();
  // Un editor vacío deja "<p><br></p>": eso es texto vacío.
  return textoPlano(resultado) ? resultado : '';
}

function convertir(nodo) {
  let html = '';
  for (const hijo of nodo.childNodes) {
    if (hijo.nodeType === Node.TEXT_NODE) {
      html += esc(hijo.textContent);
      continue;
    }
    if (hijo.nodeType !== Node.ELEMENT_NODE) continue;

    const etiqueta = ETIQUETAS[hijo.tagName];
    // Etiqueta no permitida (span, a, font, script…): se queda solo el texto
    // de adentro, salvo en script y style, que se descartan enteros.
    if (!etiqueta) {
      if (!['SCRIPT', 'STYLE', 'TEMPLATE'].includes(hijo.tagName)) html += convertir(hijo);
      continue;
    }
    if (etiqueta === 'br') {
      html += '<br>';
      continue;
    }

    const alineacion = (hijo.style?.textAlign || hijo.getAttribute('align') || '').toLowerCase();
    const estilo = BLOQUES.has(etiqueta) && ALINEACIONES.has(alineacion) && alineacion !== 'left'
      ? ` style="text-align: ${alineacion}"`
      : '';
    html += `<${etiqueta}${estilo}>${convertir(hijo)}</${etiqueta}>`;
  }
  return html;
}

/**
 * HTML listo para mostrar en la web, sea texto con formato o texto plano viejo.
 * @param {string} texto
 */
export function textoEnriquecidoHtml(texto = '') {
  if (tieneFormato(texto)) return limpiarHtml(texto);
  return texto
    .split('\n')
    .filter((renglon) => renglon.trim())
    .map((renglon) => `<p>${esc(renglon)}</p>`)
    .join('');
}

/** El texto sin formato (para buscar, el historial o mensajes). */
export function textoPlano(texto = '') {
  if (!tieneFormato(texto)) return texto.trim();
  const plantilla = document.createElement('template');
  plantilla.innerHTML = texto.replace(/<(br|\/p|\/li|\/div)\b[^>]*>/gi, ' $&');
  return plantilla.content.textContent.replace(/\s+/g, ' ').trim();
}
