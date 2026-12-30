/**
 * Barra finita debajo del encabezado, en todas las páginas: va alternando los
 * avisos. No queda fija: al bajar por la página se esconde.
 */

const AVISOS = [
  'Envíos a todo el país – Retiro gratis en Tandil',
  'Pagá como quieras a través de Mercado Pago',
];
const CADA_CUANTO = 4500;

/** @param {HTMLElement} encabezado  la barra se agrega justo después */
export function renderBarraAvisos(encabezado) {
  if (document.querySelector('.barra-avisos')) return; // al reintentar la carga
  encabezado.insertAdjacentHTML('afterend', `
    <aside class="barra-avisos" aria-label="Envíos y pagos">
      ${AVISOS.map((texto, i) => `<p${i ? '' : ' data-visible'}>${texto}</p>`).join('')}
    </aside>`);
  const textos = [...encabezado.nextElementSibling.children];
  let actual = 0;
  setInterval(() => {
    if (document.hidden) return;
    delete textos[actual].dataset.visible;
    actual = (actual + 1) % textos.length;
    textos[actual].dataset.visible = '';
  }, CADA_CUANTO);
}
