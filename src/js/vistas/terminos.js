/**
 * Términos de compra: quién vende, pago, envíos, devoluciones y garantía.
 * Los datos de quien vende están en src/config.js (`titular`). Ruta: #/terminos
 */

import { SITIO } from '../../config.js';
import { PAGOS_ACTIVOS } from '../servicios/pagos.js';
import { enlaceWhatsapp } from '../utilidades/enlaces.js';
import { esc } from '../utilidades/html.js';
import { vistaNoEncontrado } from './no-encontrado.js';

/** Lo que falta completar en src/config.js no se muestra. */
const renglon = (titulo, valor) => (valor ? `<li>${titulo}${esc(valor)}</li>` : '');

/** @type {import('../router.js').Vista} */
export function vistaTerminos(contexto) {
  if (!PAGOS_ACTIVOS) return vistaNoEncontrado(contexto);
  const { nombre, cuit, domicilio, email, atencion } = SITIO.titular;
  contexto.contenedor.innerHTML = `
    <section class="seccion contenedor compra terminos">
      <header class="seccion__encabezado">
        <h1 class="seccion__titulo">Términos de compra</h1>
      </header>

      <h2>${nombre ? 'Quién vende' : 'Contacto'}</h2>
      <ul>
        ${renglon('Munay, de ', nombre)}
        ${renglon('CUIT: ', cuit)}
        ${renglon('Domicilio: ', domicilio)}
        <li>Atención: <a href="mailto:${esc(email)}">${esc(email)}</a> o
          <a href="${enlaceWhatsapp()}" target="_blank" rel="noopener">WhatsApp ${esc(SITIO.whatsapp.visible)}</a></li>
        ${renglon('Horario de atención: ', atencion)}
      </ul>
      <p><a href="#/arrepentimiento">Botón de arrepentimiento</a></p>

      <h2>Precios y pago</h2>
      <p>Los precios están en pesos argentinos e incluyen impuestos. Antes de pagar ves el total, con el costo del envío por separado.</p>
      <p>Podés pagar con Mercado Pago, por transferencia o, si retirás en Tandil, en efectivo. Si pagás en cuotas, en Mercado Pago ves el valor de cada una y el costo financiero total. Munay no recibe los datos de tu tarjeta.</p>
      <p>Al ir a pagar con Mercado Pago te apartamos las piezas por 15 minutos, y la compra queda confirmada cuando se acredita el pago. Por transferencia, queda confirmada cuando recibimos el dinero.</p>

      <h2>Envíos</h2>
      <p>El retiro en Tandil es gratis: te escribimos para coordinar la entrega. Al resto del país enviamos por correo, a domicilio o a una sucursal. El costo y la fecha estimada se calculan según tu código postal.</p>
      <p>La fecha es una estimación del correo. Cuando despachamos el pedido te mandamos un email con el seguimiento.</p>

      <h2>Arrepentimiento</h2>
      <p>Tenés 10 días corridos desde que recibís el pedido para arrepentirte de la compra, sin dar motivos. Las piezas tienen que estar sin uso.</p>
      <p>Te devolvemos lo que pagaste, incluido el envío, por el mismo medio de pago. El envío de vuelta lo paga Munay.</p>
      <p><a class="boton boton--contorno" href="#/arrepentimiento">Botón de arrepentimiento</a></p>

      <h2>Cambios y garantía</h2>
      <p>Si la pieza llegó con una falla o no es la que compraste, escribinos y lo resolvemos sin costo. Las piezas tienen la garantía legal de 6 meses desde la entrega.</p>
      <p>Para cambiar una pieza por otra, escribinos y vemos qué opciones hay.</p>

      <h2>Tus datos</h2>
      <p>Usamos tus datos para cobrar, preparar y entregar el pedido. Los compartimos solo con los servicios que hacen falta para eso, como Mercado Pago, el correo y las plataformas de envíos y de emails. Podés pedirnos verlos, corregirlos o borrarlos por email.</p>
    </section>`;
  return { titulo: 'Términos de compra · Munay', seccion: null };
}
