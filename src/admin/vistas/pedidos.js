/**
 * Sección Pedidos (compras online). Ruta: #/pedidos
 *
 * Cada pedido muestra qué preparar, a quién y a dónde va. El botón principal
 * lo pasa al estado siguiente y, si corresponde, le avisa por email a quien
 * compró. No toca el stock ni las ventas: eso ya pasó al acreditarse el pago.
 * Los de transferencia o efectivo se cobran desde acá (migración 16).
 * Al devolver un pago de Mercado Pago, la venta se anula sola (ver la migración 15).
 * Los que van por correo se crean en Zipnova desde acá, y su estado avanza solo.
 */

import { MEDIOS_DE_PAGO, PENDIENTE } from './ventas.js';
import { mostrarAviso } from '../componentes/avisos.js';
import { pasosDe } from '../../js/servicios/pagos.js';
import { formatearPrecio } from '../../js/utilidades/formato.js';
import { esc } from '../../js/utilidades/html.js';
import { errorDeCalle, errorDeDocumento, errorDeEmail, errorDeNombre, errorDeNumero, errorDeTelefono } from '../../js/utilidades/validaciones.js';

const FILTROS = [
  { id: 'activos', texto: 'En curso', estados: ['revisar', 'a_cobrar', 'pagado', 'preparado', 'enviado'] },
  { id: 'entregados', texto: 'Entregados', estados: ['entregado'] },
  { id: 'devueltos', texto: 'Devueltos', estados: ['devuelto'] },
  { id: 'sin-pagar', texto: 'Sin pagar', estados: ['pendiente', 'vencido', 'cancelado'] },
];
const ESTADOS = {
  pendiente: 'Esperando el pago', a_cobrar: 'A cobrar', pagado: 'Para preparar', preparado: 'Preparado', enviado: 'En camino', entregado: 'Entregado',
  vencido: 'No pagó a tiempo', cancelado: 'Cancelado', revisar: 'Para revisar', devuelto: 'Devuelto',
};
const ENTREGAS = { tandil: 'Envío en Tandil', retiro: 'Retira en Tandil', envio: 'Envío', coordinar: 'Envío a coordinar' };
const ACCIONES = { preparado: 'Marcar preparado', enviado: 'Marcar enviado', entregado: 'Marcar entregado' };
const formatoFecha = new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** Estados que tienen un email para quien compró (los textos están en la función `pagos`). */
export const seAvisa = (estado, entrega) =>
  ['a_cobrar', 'pagado', 'enviado', 'entregado'].includes(estado) || (estado === 'preparado' && entrega === 'retiro');

/** Estado que sigue y el anterior, según el recorrido de la entrega (null = no hay). */
export function vecinos({ estado, entrega }) {
  const pasos = pasosDe(entrega).map((p) => p.estado);
  const i = pasos.indexOf(estado);
  return i < 0 ? { siguiente: null, anterior: null } : { siguiente: pasos[i + 1] ?? null, anterior: pasos[i - 1] ?? null };
}

/** El envío de Zipnova sigue en pie (si se anuló o venció, se puede crear otro). */
const guiaVigente = (p) => Boolean(p.guia) && !['cancelled', 'expired'].includes(p.guia.estado);

function descargarPdf(base64, nombre) {
  const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], { type: 'application/pdf' }));
  Object.assign(document.createElement('a'), { href: url, download: nombre }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** @param {{ contenedor: HTMLElement, repositorio: Object }} contexto */
export async function vistaPedidos({ contenedor, repositorio }) {
  const control = new AbortController(); // la caja es la misma para todas las secciones
  const { signal } = control;
  let filtro = FILTROS[0];
  let nuevosPrimero = true;
  let pedidos;
  let ocupado = false;

  async function cargar() {
    try {
      pedidos = await repositorio.listarPedidos();
      if (!signal.aborted) pintar();
    } catch (error) {
      if (signal.aborted) return;
      contenedor.innerHTML = `<p class="vacio">No se pudieron cargar los pedidos: ${esc(error.message)}</p>`;
    }
  }

  function pintar() {
    // Un devuelto con piezas por volver sigue en curso, hasta que se reciban
    const de = (f) => pedidos.filter((p) => (p.porVolver ? f === FILTROS[0] : f.estados.includes(p.estado)));
    // El número siempre crece: ordenar por número es ordenar por fecha
    const lista = de(filtro).sort((a, b) => (nuevosPrimero ? b.numero - a.numero : a.numero - b.numero));
    contenedor.innerHTML = `
      <div class="ventas-tablero">
        <header class="ventas-cabecera">
          <div>
            <h1>Pedidos</h1>
            <p class="ventas-cabecera__sub">Compras hechas en la web</p>
          </div>
          <div class="ventas-cabecera__acciones">
            <button type="button" class="boton boton--contorno boton--chico" data-orden title="Cambiar el orden">${nuevosPrimero ? 'Más nuevos primero ↓' : 'Más viejos primero ↑'}</button>
            <button type="button" class="boton boton--contorno boton--chico" data-recargar>Actualizar</button>
          </div>
        </header>
        <div class="ventas-periodo__opciones" role="group" aria-label="Filtrar pedidos">
          ${FILTROS.map((f) => `<button type="button" class="ventas-periodo__boton" data-filtro="${f.id}" aria-pressed="${f === filtro}">${f.texto} (${de(f).length})</button>`).join('')}
        </div>
        ${lista.length ? lista.map(pedidoHtml).join('') : '<p class="vacio">No hay pedidos en esta lista.</p>'}
      </div>`;
  }

  /** Hace un cambio, vuelve a cargar y avisa cómo salió. */
  async function hacer(accion) {
    if (ocupado) return;
    ocupado = true;
    try {
      const mensaje = await accion();
      await cargar();
      mostrarAviso(mensaje);
    } catch (error) {
      await cargar();
      mostrarAviso(error.message, 'error');
    } finally {
      ocupado = false;
    }
  }

  async function avisar(pedido, repetir) {
    const enviado = await repositorio.avisarPedido(pedido, { repetir });
    return enviado ? `Le mandamos el email a ${pedido.email}.` : 'Ese email ya se había mandado.';
  }

  /** Crear, actualizar o bajar la etiqueta. Devuelve el mensaje para mostrar. */
  async function gestionarEnvio(pedido, hacer) {
    const { guia, etiqueta, documento } = await repositorio.gestionarEnvio(pedido, hacer);
    if (hacer === 'etiqueta') {
      descargarPdf(etiqueta, `etiqueta-${pedido.numero}.pdf`);
      if (documento) descargarPdf(documento, `guia-${pedido.numero}.pdf`);
      return documento ? 'Se descargaron la etiqueta y la guía de despacho.' : 'Se descargó la etiqueta.';
    }
    if (hacer === 'actualizar') return `Zipnova: ${guia.nombre}.`;
    return `Envío creado.${guia.costo ? ` Costo en Zipnova: ${formatearPrecio(guia.costo)}.` : ''}`;
  }

  contenedor.addEventListener('click', (evento) => {
    const boton = evento.target.closest('button');
    if (!boton) return;
    if (boton.dataset.filtro) {
      filtro = FILTROS.find((f) => f.id === boton.dataset.filtro);
      pintar();
      return;
    }
    if ('orden' in boton.dataset) {
      nuevosPrimero = !nuevosPrimero;
      pintar();
      contenedor.querySelector('[data-orden]').focus();
      return;
    }
    if ('recargar' in boton.dataset) {
      cargar();
      return;
    }
    const pedido = pedidos.find((p) => p.id === boton.closest('[data-pedido]')?.dataset.pedido);
    if (!pedido) return;
    if (boton.dataset.lapiz) {
      const caja = boton.closest('dd');
      caja.innerHTML = edicionHtml(pedido, boton.dataset.lapiz);
      caja.querySelector('input').select();
      return;
    }
    if ('cancelar' in boton.dataset) {
      const { editar } = boton.form.dataset;
      pintar();
      contenedor.querySelector(`[data-pedido="${CSS.escape(pedido.id)}"] [data-lapiz="${editar}"]`)?.focus();
      return;
    }
    if (boton.dataset.volver) {
      const pregunta = pedido.estado === 'revisar'
        ? `¿Pasar el pedido #${pedido.numero} a preparar? La venta y el stock no se registran solos: cargalos en Ventas si hace falta.`
        : `¿Volver el pedido #${pedido.numero} a «${ESTADOS[boton.dataset.volver]}»? No se manda ningún email.`;
      if (!confirm(pregunta)) return;
      hacer(async () => {
        await repositorio.cambiarEstadoPedido(pedido.id, boton.dataset.volver);
        return `Pedido #${pedido.numero}: ${ESTADOS[boton.dataset.volver].toLowerCase()}.`;
      });
    }
    if ('devuelto' in boton.dataset) {
      if (!confirm(`¿Cerrar el pedido #${pedido.numero} como devuelto? Hacelo solo si ya devolviste todo el pago. Se anula la venta, si no la anulaste antes.`)) return;
      hacer(async () => {
        await repositorio.cerrarDevolucion(pedido.id);
        return `Pedido #${pedido.numero}: devuelto.`;
      });
    }
    if ('cancelarPedido' in boton.dataset) {
      if (!confirm(`¿Cancelar el pedido #${pedido.numero} sin cobrarlo? Se anula la venta y las piezas vuelven al stock. No se manda ningún email.`)) return;
      hacer(async () => {
        await repositorio.cancelarPedido(pedido.id);
        return `Pedido #${pedido.numero}: cancelado.`;
      });
    }
    if ('volvio' in boton.dataset) {
      if (!confirm(`¿Ya tenés de vuelta las piezas del pedido #${pedido.numero}? Se suman al stock.`)) return;
      hacer(async () => {
        await repositorio.recibirDevolucion(pedido.id);
        return `Pedido #${pedido.numero}: las piezas volvieron al stock.`;
      });
    }
    if (boton.dataset.envio) {
      if (boton.dataset.envio === 'crear' && !confirm(`¿Crear el envío del pedido #${pedido.numero} en Zipnova? Se descuenta de tu saldo (cobraste ${formatearPrecio(pedido.envio)} de envío). Revisá antes los datos: después no se pueden cambiar.`)) return;
      boton.disabled = true;
      hacer(() => gestionarEnvio(pedido, boton.dataset.envio));
    }
    if ('reenviar' in boton.dataset) {
      const repetir = pedido.avisos.includes(pedido.estado);
      if (repetir && !confirm(`¿Mandar otra vez el email a ${pedido.email}?`)) return;
      hacer(() => avisar(pedido, repetir));
    }
  }, { signal });

  contenedor.addEventListener('submit', (evento) => {
    evento.preventDefault();
    const { editar: dato } = evento.target.dataset;
    if (dato) {
      const editado = pedidos.find((p) => p.id === evento.target.closest('[data-pedido]').dataset.pedido);
      const datos = Object.fromEntries([...new FormData(evento.target)].map(([campo, valor]) => [campo, valor.trim()]));
      const error = EDITABLES[dato].error(datos);
      if (error) {
        mostrarAviso(error, 'error');
        return;
      }
      hacer(async () => {
        await repositorio.editarPedido(editado, datos);
        const reenviar = dato === 'email' && editado.avisos.includes(editado.estado);
        return `${EDITABLES[dato].nombre} del pedido #${editado.numero}: guardado.${reenviar ? ' Reenviale el email: el anterior fue a la otra dirección.' : ''}`;
      });
      return;
    }
    if (evento.target.dataset.cobrar) {
      const pedido = pedidos.find((p) => p.id === evento.target.dataset.cobrar);
      const { medio, entregado, avisar: conAviso } = evento.target.elements;
      const [elegido, yaEntregado, mandar] = [medio.value, Boolean(entregado?.checked), conAviso.checked];
      hacer(async () => {
        await repositorio.cobrarPedido(pedido.id, elegido, yaEntregado);
        const cambio = `Pedido #${pedido.numero}: cobrado${yaEntregado ? ' y entregado' : ''}.`;
        if (!mandar) return cambio;
        try {
          return `${cambio} ${await avisar(pedido, false)}`;
        } catch (error) {
          throw new Error(`${cambio} El email no salió: ${error.message}`);
        }
      });
      return;
    }
    const pedido = pedidos.find((p) => p.id === evento.target.dataset.avanzar);
    const estado = evento.target.dataset.estado;
    const campos = evento.target.elements;
    const seguimiento = campos.seguimiento?.value.trim();
    const conEmail = Boolean(campos.avisar?.checked);
    hacer(async () => {
      await repositorio.cambiarEstadoPedido(pedido.id, estado, seguimiento);
      const cambio = `Pedido #${pedido.numero}: ${ESTADOS[estado].toLowerCase()}.`;
      if (!conEmail) return cambio;
      try {
        return `${cambio} ${await avisar(pedido, false)}`;
      } catch (error) {
        throw new Error(`${cambio} El email no salió: ${error.message}`);
      }
    });
  }, { signal });

  contenedor.innerHTML = '<p class="cargando" role="status">Cargando…</p>';
  await cargar();
  return { limpiar: () => control.abort() };
}

/** Datos que se corrigen con el lápiz: qué campos abre cada uno y cómo se controlan. */
const EDITABLES = {
  nombre: { nombre: 'Nombre', campos: [['nombre', 'Nombre y apellido', 100]], error: (d) => errorDeNombre(d.nombre) },
  documento: { nombre: 'DNI', campos: [['documento', 'DNI', 15]], error: (d) => errorDeDocumento(d.documento) },
  email: { nombre: 'Email', campos: [['email', 'Email', 128]], error: (d) => errorDeEmail(d.email) },
  telefono: { nombre: 'Teléfono', campos: [['telefono', 'Teléfono', 30]], error: (d) => errorDeTelefono(d.telefono) },
  direccion: { nombre: 'Dirección', campos: [['direccion', 'Dirección', 160]], error: (d) => (d.direccion ? '' : 'Escribí la dirección.') },
  domicilio: {
    nombre: 'Dirección',
    campos: [['calle', 'Calle', 100], ['numero', 'Número', 15], ['piso', 'Piso, depto. o referencia', 40]],
    error: (d) => errorDeCalle(d.calle) || errorDeNumero(d.numero),
  },
};
const LAPIZ = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20l1-4L16.5 4.5l3 3L8 19l-4 1zM14 7l3 3"/></svg>';

/** Con el envío creado o despachado, el correo ya tiene los datos: solo queda el email. */
const datosFijos = (p) => p.estado === 'enviado' || guiaVigente(p);
const sePuedeEditar = (p, dato) => FILTROS[0].estados.includes(p.estado) && (dato === 'email' || !datosFijos(p));

function edicionHtml(p, dato) {
  const valores = dato === 'domicilio' ? p.domicilio : p;
  return `
    <form class="pedido__editar" data-editar="${dato}" novalidate>
      ${EDITABLES[dato].campos.map(([name, etiqueta, largo]) => `
        <input class="campo__control" name="${name}" value="${esc(valores[name])}" maxlength="${largo}" autocomplete="off" aria-label="${etiqueta}" placeholder="${etiqueta}" />`).join('')}
      <button type="submit" class="boton-texto">Guardar</button>
      <button type="button" class="boton-texto" data-cancelar>Cancelar</button>
    </form>`;
}

function textoArrepentimiento(p) {
  if (p.estado === 'a_cobrar') return 'Todavía no pagó: tocá «Cancelar el pedido».';
  return p.porMercadoPago
    ? 'Coordiná la devolución y devolvé el pago en Mercado Pago: la venta se anula sola.'
    : 'Coordiná la devolución, devolvele el dinero y tocá «Devolví el pago».';
}

/** Lo que no se cobró por Mercado Pago no se entera solo de una devolución: se cierra a mano. */
const seDevuelveAMano = (p) => p.estado === 'revisar' || (!p.porMercadoPago && ['pagado', 'preparado', 'enviado', 'entregado'].includes(p.estado));

/** Cobrar un pedido en efectivo o por transferencia. */
const cobrarHtml = (p) => `
  <form class="pedido__avanzar" data-cobrar="${esc(p.id)}">
    <label class="campo">
      <span class="campo__etiqueta">Me pagó con</span>
      <select class="campo__control" name="medio">
        ${MEDIOS_DE_PAGO.filter((m) => m !== PENDIENTE).map((m) => `<option ${m === p.medioPago ? 'selected' : ''}>${m}</option>`).join('')}
      </select>
    </label>
    ${p.entrega === 'retiro' ? `
      <label class="interruptor">
        <input type="checkbox" name="entregado" ${p.medioPago === 'Efectivo' ? 'checked' : ''} />
        <span class="interruptor__texto">Ya le entregué el pedido</span>
      </label>` : ''}
    <label class="interruptor">
      <input type="checkbox" name="avisar" checked />
      <span class="interruptor__texto">Avisarle por email</span>
    </label>
    <button type="submit" class="boton boton--chico">Cobrar ${formatearPrecio(p.total)}</button>
  </form>`;

function pedidoHtml(p) {
  const { siguiente, anterior } = vecinos(p);
  const destino = p.sucursal || [p.direccion, p.localidad, p.provincia, p.codigoPostal && `CP ${p.codigoPostal}`].filter(Boolean).join(', ');
  const enlace = /^https:\/\//.test(p.seguimiento);
  const datos = [
    ['Entrega', esc(p.envioNombre || ENTREGAS[p.entrega])],
    [p.sucursal ? 'Sucursal' : 'Dirección', p.entrega === 'retiro' ? '' : esc(destino), p.sucursal ? '' : p.domicilio ? 'domicilio' : 'direccion'],
    ['Recibe', esc(p.nombre), 'nombre'],
    ['DNI', esc(p.documento), 'documento'],
    ['Email', `<a href="mailto:${esc(p.email)}">${esc(p.email)}</a>`, 'email'],
    ['Teléfono', `<a href="tel:${esc(p.telefono.replace(/[^\d+]/g, ''))}">${esc(p.telefono)}</a>`, 'telefono'],
    ['Pago', `${esc(p.medioPago)}${p.estado === 'a_cobrar' ? ' · sin cobrar' : ''}`],
    ['Aclaraciones', esc(p.nota)],
    ['Seguimiento', enlace ? `<a href="${esc(p.seguimiento)}" target="_blank" rel="noopener">Abrir el seguimiento</a>` : esc(p.seguimiento)],
    ['Zipnova', p.guia ? `Envío ${esc(p.guia.id)} · ${esc(p.guia.nombre)}${p.guia.costo ? ` · ${formatearPrecio(p.guia.costo)}` : ''}` : ''],
    ['Emails', p.avisos.filter((a) => ESTADOS[a]).map((a) => ({ a_cobrar: 'pedido recibido', pagado: 'compra recibida', preparado: 'listo para retirar', enviado: 'en camino', entregado: 'entregado' })[a]).filter(Boolean).join(', ')],
  ].filter(([, valor]) => valor);

  return `
    <article class="panel pedido" data-pedido="${esc(p.id)}">
      <header class="pedido__cabecera">
        <h2 class="panel__titulo">#${p.numero} · ${esc(p.nombre)}</h2>
        <span class="venta__estado pedido__estado" data-estado="${p.estado}">${ESTADOS[p.estado]}</span>
        <small>${formatoFecha.format(new Date(p.creadoEn))}</small>
      </header>
      ${p.motivo ? `<p class="pedido__motivo">${esc(p.motivo)}</p>` : ''}
      ${p.avisos.includes('arrepentimiento') && !['devuelto', 'cancelado'].includes(p.estado) ? `<p class="pedido__motivo">Pidió cancelar la compra con el botón de arrepentimiento. ${textoArrepentimiento(p)}</p>` : ''}
      ${p.estado === 'devuelto' && guiaVigente(p) && p.guia.estado !== 'delivered' ? '<p class="pedido__motivo">El envío sigue creado en Zipnova. Si no lo despachaste, anulalo ahí y tocá «Actualizar envío».</p>' : ''}
      <ul class="pedido__items">
        ${p.items.map((i) => `<li><span><strong>${i.cantidad} ×</strong> ${esc(i.nombre)}${i.variante && i.variante !== 'Único' ? ` (${esc(i.variante)})` : ''}</span><span>${formatearPrecio(i.precio * i.cantidad)}</span></li>`).join('')}
        ${p.envio ? `<li><span>Envío</span><span>${formatearPrecio(p.envio)}</span></li>` : ''}
        <li><strong>Total</strong><strong>${formatearPrecio(p.total)}</strong></li>
      </ul>
      <dl class="pedido__datos">${datos.map(([k, v, dato]) => `<div><dt>${k}</dt><dd>${v}${dato && sePuedeEditar(p, dato)
    ? ` <button type="button" class="pedido__lapiz" data-lapiz="${dato}" aria-label="Editar ${k.toLowerCase()}" title="Editar">${LAPIZ}</button>` : ''}</dd></div>`).join('')}</dl>
      ${!['enviado', 'devuelto'].includes(p.estado) && guiaVigente(p) ? '<p class="campo__ayuda">El envío ya está en Zipnova con estos datos. Para corregirlos, anulalo ahí y tocá «Actualizar envío».</p>' : ''}
      ${p.porZipnova && (['pagado', 'preparado'].includes(p.estado) || (['enviado', 'devuelto'].includes(p.estado) && guiaVigente(p))) ? `
        <div class="pedido__envio">
          ${guiaVigente(p) ? `
            ${p.estado === 'devuelto' ? '' : '<button type="button" class="boton boton--chico" data-envio="etiqueta">Descargar etiqueta</button>'}
            <button type="button" class="boton boton--contorno boton--chico" data-envio="actualizar">Actualizar envío</button>`
            : '<button type="button" class="boton boton--chico" data-envio="crear">Crear envío en Zipnova</button>'}
        </div>` : ''}
      ${p.porVolver ? `
        <div class="pedido__envio">
          <button type="button" class="boton boton--chico" data-volvio>La pieza volvió</button>
        </div>` : ''}
      ${p.estado === 'a_cobrar' ? cobrarHtml(p) : ''}
      ${siguiente ? `
        <form class="pedido__avanzar" data-avanzar="${esc(p.id)}" data-estado="${siguiente}">
          ${siguiente === 'enviado' ? `
            <label class="campo">
              <span class="campo__etiqueta">Seguimiento <small>(opcional: link de Zipnova o número)</small></span>
              <input class="campo__control" name="seguimiento" maxlength="300" autocomplete="off" value="${esc(p.seguimiento)}" />
            </label>` : ''}
          ${seAvisa(siguiente, p.entrega) ? `
            <label class="interruptor">
              <input type="checkbox" name="avisar" checked />
              <span class="interruptor__texto">Avisarle por email</span>
            </label>` : ''}
          <button type="submit" class="boton boton--chico">${siguiente === 'preparado' && p.entrega === 'retiro' ? 'Marcar listo para retirar' : ACCIONES[siguiente]}</button>
        </form>` : ''}
      <footer class="venta__acciones">
        ${p.estado === 'a_cobrar' ? '<button type="button" class="boton-texto" data-cancelar-pedido>Cancelar el pedido</button>' : ''}
        ${seDevuelveAMano(p) ? '<button type="button" class="boton-texto" data-devuelto>Devolví el pago: cerrar el pedido</button>' : ''}
        ${p.estado === 'revisar' ? '<button type="button" class="boton-texto" data-volver="pagado">Ya lo resolví: pasar a preparar</button>' : ''}
        ${seAvisa(p.estado, p.entrega) ? `<button type="button" class="boton-texto" data-reenviar>${p.avisos.includes(p.estado) ? 'Reenviar' : 'Mandar'} el email de este estado</button>` : ''}
        ${anterior ? `<button type="button" class="boton-texto" data-volver="${anterior}">Volver a «${ESTADOS[anterior]}»</button>` : ''}
      </footer>
    </article>`;
}
