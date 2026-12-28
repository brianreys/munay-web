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
const CLAVE_DEMO = 'munay-demo-pedidos';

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

/**
 * Costo y plazo del envío. Lista vacía = no se pudo calcular (se coordina por email).
 * @param {{ codigoPostal: string, localidad: string, provincia: string }} destino
 * @returns {Promise<Array<{ id, nombre, detalle, precio, llega }>>}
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
  return url;
}

/** Datos de un pedido por su código privado. */
export async function consultarPedido(codigo) {
  if (!PAGOS_SIMULADOS) return llamar('estado', { codigo });
  const pedido = pedidosDemo()[codigo];
  if (!pedido) throw new Error('No encontramos ese pedido.');
  return pedido;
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

/** Costos INVENTADOS, solo para probar la pantalla. CP 9999 = no se pudo calcular. */
function cotizarDemo({ codigoPostal }) {
  const cp = /\d{4}/.exec(codigoPostal)?.[0];
  if (!cp) throw new Error('Revisá el código postal: son 4 números.');
  if (cp === '7000') return [{ id: 'tandil', nombre: 'Envío en Tandil', detalle: 'Gratis', precio: 0, llega: null }];
  if (cp === '9999') return [];
  const llega = (dias) => new Date(Date.now() + dias * 86400_000).toISOString();
  return [
    { id: 'demo-sucursal', nombre: 'Retiro en sucursal', detalle: 'Correo de prueba · Sucursal Centro', precio: 5000, llega: llega(7) },
    { id: 'demo-domicilio', nombre: 'Envío a domicilio', detalle: 'Correo de prueba', precio: 8000, llega: llega(5) },
  ];
}

function iniciarPagoDemo(piezas, datos, envio) {
  const pedidos = pedidosDemo();
  const codigo = `demo-${Date.now()}`;
  pedidos[codigo] = {
    numero: 1001 + Object.keys(pedidos).length,
    estado: 'pendiente',
    pagado: false,
    entrega: envio?.id === 'tandil' ? 'tandil' : datos.entrega === 'envio' && !envio ? 'coordinar' : datos.entrega,
    envio: envio?.precio ?? 0,
    envioNombre: envio?.nombre ?? '',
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
  pedidos[codigo] = { ...pedidos[codigo], estado, pagado: estado === 'pagado' };
  localStorage.setItem(CLAVE_DEMO, JSON.stringify(pedidos));
}

/**
 * Mercado Pago devuelve a `/?pedido=CODIGO&…`: se pasa a la página del pedido
 * y se limpian de la dirección los datos que agrega.
 */
export function atenderRegresoDePago() {
  const codigo = new URLSearchParams(window.location.search).get('pedido');
  if (!codigo || !/^[\w-]+$/.test(codigo)) return;
  history.replaceState(null, '', `${window.location.pathname}#/pedido/${codigo}`);
}
