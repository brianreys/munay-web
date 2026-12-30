/**
 * Barra finita arriba de todo (antes del encabezado), solo en la página de
 * inicio: va alternando los avisos. No queda fija: al bajar se esconde.
 */

const AVISOS = [
  'Envíos a todo el país • Retiro gratis en Tandil',
  'Pagá como quieras a través de Mercado Pago',
];
const CADA_CUANTO = 4500;

const barraAvisosHtml = () => `
  <aside class="barra-avisos" aria-label="Envíos y pagos" data-barra-avisos>
    ${AVISOS.map((texto, i) => `<p${i ? '' : ' data-visible'}>${texto}</p>`).join('')}
  </aside>`;

/** @returns {() => void} para sacarla al salir de la página de inicio */
export function mostrarBarraAvisos() {
  const contenedor = document.getElementById('avisos');
  contenedor.innerHTML = barraAvisosHtml();
  const textos = [...contenedor.querySelector('[data-barra-avisos]').children];
  let actual = 0;
  const reloj = setInterval(() => {
    if (document.hidden) return;
    delete textos[actual].dataset.visible;
    actual = (actual + 1) % textos.length;
    textos[actual].dataset.visible = '';
  }, CADA_CUANTO);
  return () => {
    clearInterval(reloj);
    contenedor.replaceChildren();
  };
}
