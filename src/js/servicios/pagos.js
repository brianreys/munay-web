/**
 * Compra online con Mercado Pago (ver docs/CHECKOUT-Y-ENVIOS.md).
 *
 * La web solo manda qué piezas y cuántas: los precios, el stock y la
 * confirmación del pago los resuelve la función `pagos` de Supabase.
 *
 * Encendido:
 *  - modo demo: siempre, con un pago SIMULADO (no toca Mercado Pago ni el stock).
 *  - con Supabase: solo si VITE_PAGOS_ONLINE=si. En la web publicada no está
 *    puesta, así que la compra online no aparece.
 */

import { supabaseConfigurado } from './supabase-cliente.js';

export const PAGOS_SIMULADOS = !supabaseConfigurado;
export const PAGOS_ACTIVOS = PAGOS_SIMULADOS || import.meta.env.VITE_PAGOS_ONLINE === 'si';

/** Con la compra encendida, la lista de consulta pasa a ser el carrito. */
export const RUTA_LISTA = PAGOS_ACTIVOS ? '#/carrito' : '#/consulta';

const CLAVE_PENDIENTE = 'munay-pedido-pendiente';
export const CLAVE_DEMO = 'munay-demo-pedidos';
const CLAVE_BORRADOR = 'munay-compra';
const CLAVE_LINK = 'munay-pago-link';

/** Código del último pedido que se empezó a pagar (para soltarlo si se intenta de nuevo). */
export const pedidoPendiente = {
  leer() {
    try { return localStorage.getItem(CLAVE_PENDIENTE); } catch { return null; }
  },
  guardar(codigo) {
    try { localStorage.setItem(CLAVE_PENDIENTE, codigo); } catch { /* sin almacenamiento */ }
  },
  borrar() {
    try { localStorage.removeItem(CLAVE_PENDIENTE); } catch { /* sin almacenamiento */ }
  },
};

/** Lo escrito en el formulario de compra. Se borra al cerrar la pestaña o al pagar. */
export const borrador = {
  leer() {
    try { return JSON.parse(sessionStorage.getItem(CLAVE_BORRADOR)); } catch { return null; }
  },
  guardar(datos) {
    try { sessionStorage.setItem(CLAVE_BORRADOR, JSON.stringify(datos)); } catch { /* sin almacenamiento */ }
  },
  borrar() {
    try { sessionStorage.removeItem(CLAVE_BORRADOR); } catch { /* sin almacenamiento */ }
  },
};

/**
 * Recorrido de un pedido pagado, según la entrega. Lo usan la página del
 * pedido y el panel.
 * @returns {Array<{ estado: string, texto: string }>}
 */
export const pasosDe = (entrega) => [
  { estado: 'pagado', texto: 'Pago recibido' },
  { estado: 'preparado', texto: entrega === 'retiro' ? 'Listo para retirar' : 'Preparado' },
  ...(entrega === 'retiro' ? [] : [{ estado: 'enviado', texto: 'En camino' }]),
  { estado: 'entregado', texto: 'Entregado' },
];

/**
 * Costo y plazo del envío. Lista vacía = no se pudo calcular (se coordina por email).
 * @param {{ codigoPostal: string, localidad: string, provincia: string }} destino
 * @returns {Promise<Array<{ id, tipo: 'sucursal'|'domicilio', nombre, detalle, precio, llega }>>}
 */
export async function cotizarEnvio(piezas, destino) {
  if (PAGOS_SIMULADOS) return cotizarDemo(destino);
  const { opciones } = await llamar('cotizar', { items: itemsDe(piezas), destino });
  return opciones;
}

const itemsDe = (piezas) => piezas.map((p) => ({ variante: p.variante.id, cantidad: p.cantidad }));

/**
 * Inicia la compra.
 * @param {Array<{ producto, variante, cantidad }>} piezas
 * @param {Object} datos  lo que se completó en el formulario
 * @param {Object|null} envio  opción elegida de `cotizarEnvio` (el servidor la vuelve a calcular)
 * @returns {Promise<string>} dirección a la que hay que ir para pagar
 */
export async function iniciarPago(piezas, datos, envio = null) {
  if (PAGOS_SIMULADOS) return iniciarPagoDemo(piezas, datos, envio);
  const { codigo, url } = await llamar('crear', {
    items: itemsDe(piezas),
    datos,
    envio: envio && { id: envio.id, precio: envio.precio },
    anterior: pedidoPendiente.leer(),
  });
  pedidoPendiente.guardar(codigo);
  try { localStorage.setItem(CLAVE_LINK, JSON.stringify({ codigo, url })); } catch { /* sin almacenamiento */ }
  return url;
}

/**
 * Dónde seguir pagando un pedido que todavía no se pagó: la misma orden de Mercado Pago, que
 * sigue abierta aunque rechace una tarjeta. No se manda al carrito porque las piezas ya están
 * apartadas para ese pedido (una pieza única figuraría sin stock). Vacío = no se sabe.
 */
export function linkParaPagar(codigo, delServidor) {
  let guardado = null;
  try { guardado = JSON.parse(localStorage.getItem(CLAVE_LINK)); } catch { /* sin almacenamiento */ }
  const url = delServidor || (guardado?.codigo === codigo ? guardado.url : '');
  return /^https:\/\/([\w-]+\.)*mercadopago\.com(\.ar)?\//.test(url) ? url : '';
}

/** Datos de un pedido por su código privado. */
export async function consultarPedido(codigo) {
  if (!PAGOS_SIMULADOS) return llamar('estado', { codigo });
  const pedido = pedidosDemo()[codigo];
  if (!pedido) throw new Error('No encontramos ese pedido.');
  return pedido;
}

/**
 * Botón de arrepentimiento.
 * @returns {Promise<{ gestion: string }>} código para seguir el trámite
 */
export async function pedirArrepentimiento(numero, email) {
  if (!PAGOS_SIMULADOS) return llamar('arrepentimiento', { numero, email });
  const pedidos = pedidosDemo();
  const [codigo, pedido] = Object.entries(pedidos).find(([, p]) => p.numero === numero && p.pagado && p.cliente?.email.toLowerCase() === email.toLowerCase()) ?? [];
  if (!pedido) throw new Error('No encontramos una compra con ese número y ese email.');
  pedidos[codigo] = { ...pedido, avisos: [...new Set([...(pedido.avisos ?? []), 'arrepentimiento'])] };
  localStorage.setItem(CLAVE_DEMO, JSON.stringify(pedidos));
  return { gestion: `ARR-${numero}-DEMO` };
}

async function llamar(accion, cuerpo) {
  const clave = import.meta.env.VITE_SUPABASE_ANON_KEY;
  let respuesta;
  try {
    respuesta = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/pagos/${accion}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: clave },
      body: JSON.stringify(cuerpo),
    });
  } catch {
    throw new Error('No hay conexión. Revisá internet y probá de nuevo.');
  }
  const datos = await respuesta.json().catch(() => ({}));
  if (!respuesta.ok) throw new Error(datos.error ?? 'No pudimos iniciar el pago. Probá de nuevo en un momento.');
  return datos;
}

/* ----- Pago simulado (modo demo) --------------------------------------------- */

function pedidosDemo() {
  try { return JSON.parse(localStorage.getItem(CLAVE_DEMO) ?? '{}'); } catch { return {}; }
}

/**
 * Costos fijos, solo para probar la pantalla: los que cotizó Correo Argentino a
 * Olavarría el 28/12/2026. CP 9410 = no se pudo calcular.
 */
function cotizarDemo({ codigoPostal }) {
  if (codigoPostal === '7000') return [{ id: 'tandil', tipo: 'domicilio', nombre: 'Envío en Tandil', detalle: 'Gratis', precio: 0, llega: null }];
  if (codigoPostal === '9410') return [];
  const llega = (dias) => new Date(Date.now() + dias * 86400_000).toISOString();
  return [
    { id: 'pickup_point:demo:1', tipo: 'sucursal', nombre: 'Retiro en sucursal', detalle: 'Correo Argentino · Sucursal de ejemplo · Calle 123', precio: 12995, llega: llega(8) },
    { id: 'demo-domicilio', tipo: 'domicilio', nombre: 'Entrega a domicilio', detalle: 'Correo Argentino', precio: 18067, llega: llega(8) },
  ];
}

function iniciarPagoDemo(piezas, datos, envio) {
  const pedidos = pedidosDemo();
  const codigo = `demo-${Date.now()}`;
  const sucursal = envio?.tipo === 'sucursal' ? envio.detalle.split(' · ').slice(1).join(' · ') : '';
  pedidos[codigo] = {
    codigo,
    creadoEn: new Date().toISOString(),
    cliente: { ...datos, direccion: datos.calle && !sucursal ? [`${datos.calle} ${datos.numero}`, datos.piso].filter(Boolean).join(', ') : '' },
    seguimiento: '',
    sucursal,
    numero: 1001 + Object.keys(pedidos).length,
    estado: 'pendiente',
    pago: 'sin_pagar',
    pagado: false,
    entrega: envio?.id === 'tandil' ? 'tandil' : datos.entrega === 'envio' && !envio ? 'coordinar' : datos.entrega,
    envio: envio?.precio ?? 0,
    envioNombre: envio?.precio ? `${envio.nombre} (${envio.detalle.split(' · ')[0]})` : '',
    total: (envio?.precio ?? 0) + piezas.reduce((suma, p) => suma + p.variante.precio * p.cantidad, 0),
    items: piezas.map((p) => ({
      nombre: p.producto.nombre,
      variante: p.producto.variantes.length > 1 ? p.variante.nombre : '',
      cantidad: p.cantidad,
      precio: p.variante.precio,
    })),
  };
  localStorage.setItem(CLAVE_DEMO, JSON.stringify(pedidos));
  return `#/pedido/${codigo}`;
}

/** Botones "simular" de la página del pedido, solo en modo demo. */
export function resolverPagoDemo(codigo, estado) {
  const pedidos = pedidosDemo();
  if (!pedidos[codigo]) return;
  // Como en Mercado Pago: un rechazo no cierra el pedido, se puede probar con otro medio
  const pago = ['rechazado', 'en_revision', 'sin_pagar'].includes(estado) ? estado : '';
  pedidos[codigo] = { ...pedidos[codigo], estado: pago ? 'pendiente' : estado, pago, pagado: estado === 'pagado', pagadoEn: estado === 'pagado' ? new Date().toISOString() : null };
  localStorage.setItem(CLAVE_DEMO, JSON.stringify(pedidos));
}

/**
 * Mercado Pago devuelve a `/?pedido=CODIGO&status=…`: se pasa a la página del pedido
 * y se limpian de la dirección los datos que agrega. Cómo terminó el intento queda en el
 * historial: solo elige el mensaje, el pedido se confirma con lo que responde el servidor.
 */
export function atenderRegresoDePago() {
  const datos = new URLSearchParams(window.location.search);
  const codigo = datos.get('pedido');
  if (!codigo || !/^[\w-]+$/.test(codigo)) return;
  history.replaceState({ regresoDePago: datos.get('status') ?? '' }, '', `${window.location.pathname}#/pedido/${codigo}`);
}
