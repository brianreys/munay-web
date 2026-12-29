/**
 * Botón de arrepentimiento (Disposición 954/2025 y art. 34 de la Ley 24.240).
 * Sin registro ni explicaciones: solo lo necesario para ubicar la compra.
 * Ruta: #/arrepentimiento
 */

import { PAGOS_ACTIVOS, pedirArrepentimiento } from '../servicios/pagos.js';
import { enlaceWhatsapp } from '../utilidades/enlaces.js';
import { esc } from '../utilidades/html.js';
import { errorDeEmail } from '../utilidades/validaciones.js';
import { vistaNoEncontrado } from './no-encontrado.js';

/** @type {import('../router.js').Vista} */
export function vistaArrepentimiento(contexto) {
  if (!PAGOS_ACTIVOS) return vistaNoEncontrado(contexto);
  const { contenedor } = contexto;
  const control = new AbortController();
  contenedor.innerHTML = `
    <section class="seccion contenedor compra arrepentimiento">
      <header class="seccion__encabezado">
        <h1 class="seccion__titulo">Botón de arrepentimiento</h1>
        <p>Podés cancelar tu compra hasta 10 días corridos después de recibirla, sin dar motivos y sin costo.</p>
      </header>
      <form class="compra__grupo" data-formulario novalidate>
        <div class="compra__campo">
          <label for="arrepentimiento-numero">Número de pedido</label>
          <input id="arrepentimiento-numero" name="numero" inputmode="numeric" maxlength="12" autocomplete="off" placeholder="Ej: 1006" />
          <p class="compra__ayuda">Está en el email de tu compra.</p>
        </div>
        <div class="compra__campo">
          <label for="arrepentimiento-email">Email con el que compraste</label>
          <input id="arrepentimiento-email" name="email" type="email" maxlength="128" autocomplete="email" autocapitalize="off" spellcheck="false" />
        </div>
        <p class="compra__error" data-error role="alert" hidden></p>
        <button type="submit" class="boton boton--ancho">Quiero arrepentirme de la compra</button>
        <p class="compra__ayuda">¿No encontrás el número o compraste por mensaje?
          <a href="${enlaceWhatsapp('¡Hola! Quiero arrepentirme de una compra.')}" target="_blank" rel="noopener">Escribinos por WhatsApp</a>.</p>
      </form>
    </section>`;

  const formulario = contenedor.querySelector('[data-formulario]');
  const caja = contenedor.querySelector('[data-error]');
  const boton = formulario.querySelector('button');
  const mostrarError = (mensaje) => {
    caja.textContent = mensaje;
    caja.hidden = !mensaje;
  };

  formulario.addEventListener('submit', async (evento) => {
    evento.preventDefault();
    const numero = Number(formulario.elements.numero.value.replace(/\D/g, ''));
    const email = formulario.elements.email.value.trim();
    const error = numero ? errorDeEmail(email) : 'Escribí el número de tu pedido.';
    mostrarError(error);
    if (error) return;
    boton.disabled = true;
    try {
      const { gestion } = await pedirArrepentimiento(numero, email);
      if (control.signal.aborted) return;
      contenedor.innerHTML = `
        <section class="seccion contenedor compra arrepentimiento">
          <header class="seccion__encabezado">
            <p class="sobretitulo">Pedido #${numero}</p>
            <h1 class="seccion__titulo" tabindex="-1">Recibimos tu pedido de cancelación</h1>
            <p role="status">Tu código de gestión es <strong>${esc(gestion)}</strong>. Guardalo.</p>
          </header>
          <div class="compra__sigue">
            <p>Te escribimos por email para coordinar la devolución. Si ya recibiste el paquete, el envío de vuelta lo paga Munay.</p>
          </div>
        </section>`;
      contenedor.querySelector('h1').focus();
    } catch (fallo) {
      if (control.signal.aborted) return;
      mostrarError(fallo.message);
      boton.disabled = false;
    }
  }, { signal: control.signal });

  return { titulo: 'Botón de arrepentimiento · Munay', seccion: null, limpiar: () => control.abort() };
}
