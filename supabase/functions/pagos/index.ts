/**
 * MUNAY · Función `pagos` (Supabase Edge Function).
 *
 *   POST …/pagos/crear   la web inicia una compra → { codigo, url } para pagar
 *   POST …/pagos/estado  la web consulta un pedido por su código privado
 *   POST …/pagos/aviso   Mercado Pago avisa que algo cambió (webhook)
 *
 * Secretos (Supabase → Edge Functions → Secrets). Nunca van en el código:
 *   MP_ACCESS_TOKEN    Access Token de la aplicación de Mercado Pago
 *   MP_FIRMA_SECRETA   clave secreta de la sección Webhooks
 *   ORIGENES           webs que pueden usarla, separadas por coma
 *                      (ej: https://munaypiezas.com.ar,http://localhost:5173)
 *   MP_CUOTAS          opcional: máximo de cuotas (1 a 36)
 * SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY los pone Supabase.
 *
 * Reglas: los precios salen de la base, nunca del navegador; y un pedido solo
 * se da por pagado con lo que responde Mercado Pago al consultarle la orden.
 *
 * No usa librerías, así se puede pegar tal cual en el editor de Supabase.
 */

const MP = 'https://api.mercadopago.com/v1/orders';
const MINUTOS_PARA_PAGAR = 30;
/** La reserva dura un poco más que la orden: un pago de último momento no se queda sin pieza. */
const MINUTOS_DE_RESERVA = 40;

export type Entorno = Record<string, string | undefined>;

/** Error con un mensaje que se le puede mostrar a la clienta. */
class ErrorVisible extends Error {
  constructor(mensaje: string, public codigoHttp = 400) {
    super(mensaje);
  }
}

export async function atender(pedido: Request, env: Entorno): Promise<Response> {
  const accion = new URL(pedido.url).pathname.replace(/\/+$/, '').split('/').pop();
  if (accion === 'aviso') return atenderAviso(pedido, env);

  const origen = pedido.headers.get('origin') ?? '';
  const permitido = (env.ORIGENES ?? '').split(',').map((o) => o.trim().replace(/\/$/, '')).filter(Boolean).includes(origen);
  const cors: Record<string, string> = permitido
    ? { 'Access-Control-Allow-Origin': origen, 'Access-Control-Allow-Headers': 'authorization, apikey, content-type', Vary: 'Origin' }
    : {};
  const responder = (cuerpo: unknown, status = 200) =>
    new Response(JSON.stringify(cuerpo), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

  if (pedido.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (!permitido) return responder({ error: 'Origen no permitido.' }, 403);
  if (pedido.method !== 'POST') return responder({ error: 'Método no permitido.' }, 405);

  try {
    const cuerpo = await pedido.json().catch(() => null);
    if (!cuerpo || typeof cuerpo !== 'object') throw new ErrorVisible('No llegaron los datos del pedido.');
    if (accion === 'crear') return responder(await crear(cuerpo, origen, pedido, env));
    if (accion === 'estado') return responder(await estado(cuerpo, env));
    return responder({ error: 'No existe.' }, 404);
  } catch (error) {
    if (error instanceof ErrorVisible) return responder({ error: error.message }, error.codigoHttp);
    console.error('pagos:', error);
    return responder({ error: 'No pudimos conectar con el sistema de pagos. Probá de nuevo en un momento.' }, 502);
  }
}

/* ----- Crear ---------------------------------------------------------------- */

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const CODIGO = /^[0-9a-f]{64}$/;

/** Revisa y recorta lo que llega del navegador. */
export function validarCompra(cuerpo: any) {
  const texto = (valor: unknown, largo: number) => (typeof valor === 'string' ? valor.trim().slice(0, largo) : '');
  const items = Array.isArray(cuerpo.items) ? cuerpo.items : [];
  if (!items.length || items.length > 30) throw new ErrorVisible('El pedido no tiene productos.');
  for (const i of items) {
    if (!UUID.test(i?.variante ?? '') || !Number.isInteger(i?.cantidad) || i.cantidad < 1 || i.cantidad > 99) {
      throw new ErrorVisible('Hay una pieza con datos incorrectos. Volvé a armar el pedido.');
    }
  }
  const c = cuerpo.datos ?? {};
  const datos = {
    nombre: texto(c.nombre, 100),
    email: texto(c.email, 128),
    telefono: texto(c.telefono, 30),
    avisarWhatsapp: c.avisarWhatsapp === true,
    entrega: texto(c.entrega, 20),
    direccion: texto(c.direccion, 200),
    localidad: texto(c.localidad, 80),
    provincia: texto(c.provincia, 60),
    codigoPostal: texto(c.codigoPostal, 10),
    nota: texto(c.nota, 500),
  };
  if (datos.nombre.length < 3) throw new ErrorVisible('Escribí tu nombre y apellido.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(datos.email)) throw new ErrorVisible('Revisá tu email: parece incompleto.');
  if (datos.telefono.replace(/\D/g, '').length < 8) throw new ErrorVisible('Revisá tu teléfono: faltan números.');
  if (!['tandil', 'retiro', 'coordinar'].includes(datos.entrega)) throw new ErrorVisible('Elegí cómo querés recibir el pedido.');
  if (datos.entrega !== 'retiro' && datos.direccion.length < 4) throw new ErrorVisible('Escribí la dirección de entrega.');
  if (datos.entrega === 'coordinar' && (!datos.localidad || !datos.provincia || !datos.codigoPostal)) {
    throw new ErrorVisible('Completá la localidad, la provincia y el código postal.');
  }
  if (datos.entrega === 'tandil') Object.assign(datos, { localidad: 'Tandil', provincia: 'Buenos Aires', codigoPostal: '7000' });
  return { items: items.map((i: any) => ({ variante: i.variante, cantidad: i.cantidad })), datos };
}

/** Cuerpo de la orden de Mercado Pago. El total tiene que ser igual a la suma de los ítems. */
export function armarOrden(ped: any, web: string, cuotas?: string) {
  const vuelta = `${web}/?pedido=${ped.codigo}`;
  const items = ped.items.map((i: any) => ({
    title: (i.variante_nombre && i.variante_nombre !== 'Único' ? `${i.producto_nombre} (${i.variante_nombre})` : i.producto_nombre).slice(0, 256),
    unit_price: Number(i.precio_unitario).toFixed(2),
    quantity: i.cantidad,
  }));
  if (Number(ped.envio) > 0) items.push({ title: 'Envío', unit_price: Number(ped.envio).toFixed(2), quantity: 1 });
  const maximo = Number(cuotas);
  return {
    type: 'online',
    processing_mode: 'manual',
    total_amount: Number(ped.total).toFixed(2),
    external_reference: ped.codigo,
    expiration_time: `PT${MINUTOS_PARA_PAGAR}M`,
    payer: { email: ped.email },
    items,
    config: {
      statement_descriptor: 'MUNAY',
      online: { success_url: vuelta, failure_url: vuelta, pending_url: vuelta, auto_return: 'approved' },
      payment_method: {
        // Efectivo (Rapipago, Pago Fácil): se acredita tarde y la reserva vence antes
        not_allowed_types: ['ticket', 'atm'],
        ...(Number.isInteger(maximo) && maximo >= 1 && maximo <= 36 ? { max_installments: maximo } : {}),
      },
    },
  };
}

async function crear(cuerpo: any, web: string, pedido: Request, env: Entorno) {
  const { items, datos } = validarCompra(cuerpo);

  // Volvió sin pagar y prueba otra vez: se suelta el intento anterior, que tenía las piezas apartadas
  if (CODIGO.test(cuerpo.anterior ?? '')) {
    const anterior = await rpc('pedido_completo', { p_codigo: cuerpo.anterior }, env);
    if (anterior?.estado === 'pendiente') {
      if (!(await soltar(anterior, env))) {
        throw new ErrorVisible('Tu pago anterior todavía se está procesando. Revisá el estado de ese pedido antes de pagar de nuevo.', 409);
      }
    }
  }

  const ip = (pedido.headers.get('x-forwarded-for') ?? '').split(',')[0].trim();
  const huella = ip ? (await hmac(env.SUPABASE_SERVICE_ROLE_KEY ?? '', ip)).slice(0, 32) : '';
  const ped = await rpc('crear_pedido', { p_items: items, p_datos: datos, p_origen: huella, p_minutos: MINUTOS_DE_RESERVA }, env);

  try {
    const orden = await mp('', env, { method: 'POST', body: JSON.stringify(armarOrden(ped, web, env.MP_CUOTAS)) }, ped.codigo);
    if (!orden.id || !orden.checkout_url) throw new Error('Mercado Pago no devolvió el link de pago.');
    await base(`pedidos?id=eq.${ped.id}`, env, { method: 'PATCH', body: JSON.stringify({ mp_orden: orden.id }) });
    return { codigo: ped.codigo, numero: ped.numero, url: orden.checkout_url };
  } catch (error) {
    await rpc('liberar_pedido', { p_pedido: ped.id, p_estado: 'cancelado', p_motivo: 'No se pudo iniciar el pago.' }, env);
    throw error;
  }
}

/** Cancela la orden en Mercado Pago y devuelve las piezas. false = no se pudo (quizás ya pagó). */
async function soltar(ped: any, env: Entorno): Promise<boolean> {
  if (ped.mp_orden) {
    const orden = await mp(`/${ped.mp_orden}`, env);
    if (orden.status === 'created' || orden.status === 'action_required') {
      try {
        await mp(`/${ped.mp_orden}/cancel`, env, { method: 'POST' }, `cancelar-${ped.codigo}`.slice(0, 128));
      } catch (error) {
        console.error('No se pudo cancelar la orden:', error);
        return false;
      }
    } else if (!TERMINADAS.includes(orden.status)) {
      await aplicar(orden, ped, env);
      return false;
    }
  }
  await rpc('liberar_pedido', { p_pedido: ped.id, p_estado: 'cancelado', p_motivo: 'Se empezó un pago nuevo.' }, env);
  return true;
}

/* ----- Estado ---------------------------------------------------------------- */

async function estado(cuerpo: any, env: Entorno) {
  if (!CODIGO.test(cuerpo.codigo ?? '')) throw new ErrorVisible('No encontramos ese pedido.', 404);
  let ped = await rpc('pedido_completo', { p_codigo: cuerpo.codigo }, env);
  if (!ped) throw new ErrorVisible('No encontramos ese pedido.', 404);

  // Si el aviso de Mercado Pago todavía no llegó, se le pregunta directamente
  if (ped.estado === 'pendiente' && ped.mp_orden) {
    try {
      await aplicar(await mp(`/${ped.mp_orden}`, env), ped, env);
      ped = await rpc('pedido_completo', { p_codigo: cuerpo.codigo }, env);
    } catch (error) {
      console.error('No se pudo consultar la orden:', error);
    }
  }

  // Sin dirección, teléfono ni email: el link puede terminar compartido
  return {
    numero: ped.numero,
    estado: ped.estado,
    pagado: Boolean(ped.pagado_en),
    entrega: ped.entrega,
    envio: Number(ped.envio),
    total: Number(ped.total),
    creadoEn: ped.creado_en,
    items: ped.items.map((i: any) => ({
      nombre: i.producto_nombre, variante: i.variante_nombre, cantidad: i.cantidad, precio: Number(i.precio_unitario),
    })),
  };
}

/* ----- Aviso de Mercado Pago ---------------------------------------------------- */

async function atenderAviso(pedido: Request, env: Entorno): Promise<Response> {
  if (pedido.method !== 'POST') return new Response('Método no permitido', { status: 405 });
  const url = new URL(pedido.url);
  if (!(await firmaValida(pedido.headers, url.searchParams.get('data.id') ?? '', env.MP_FIRMA_SECRETA ?? ''))) {
    return new Response('Firma inválida', { status: 401 });
  }
  try {
    const aviso = await pedido.json().catch(() => ({}));
    const id = String(aviso?.data?.id ?? url.searchParams.get('data.id') ?? '');
    if (!/^ORD\w+$/i.test(id)) return new Response('Sin orden', { status: 200 });

    const encontrados = await base(`pedidos?mp_orden=eq.${id.toUpperCase()}&select=id,codigo,estado,pagado_en,mp_orden`, env);
    // Órdenes que no son de la web (ej: el aviso de prueba del panel): se responde bien y listo
    if (!encontrados?.length) return new Response('Pedido desconocido', { status: 200 });
    await aplicar(await mp(`/${encontrados[0].mp_orden}`, env), encontrados[0], env);
    return new Response('ok', { status: 200 });
  } catch (error) {
    console.error('aviso:', error);
    return new Response('Error', { status: 500 }); // Mercado Pago vuelve a intentar
  }
}

/** Compara la firma del encabezado `x-signature` con la calculada con la clave secreta. */
export async function firmaValida(encabezados: Headers, dataId: string, secreto: string): Promise<boolean> {
  const partes = Object.fromEntries(
    (encabezados.get('x-signature') ?? '').split(',').map((p) => p.split('=').map((t) => t.trim())),
  );
  if (!secreto || !partes.ts || !partes.v1) return false;
  const requestId = encabezados.get('x-request-id') ?? '';
  const texto = [dataId && `id:${dataId.toLowerCase()}`, requestId && `request-id:${requestId}`, `ts:${partes.ts}`]
    .filter(Boolean).join(';') + ';';
  const esperada = await hmac(secreto, texto);
  if (esperada.length !== partes.v1.length) return false;
  let distinto = 0;
  for (let i = 0; i < esperada.length; i++) distinto |= esperada.charCodeAt(i) ^ partes.v1.charCodeAt(i);
  return distinto === 0;
}

/* ----- En común ------------------------------------------------------------------ */

/** Estados de una orden que ya no se va a pagar. */
const TERMINADAS = ['failed', 'canceled', 'cancelled', 'expired'];

/** Pasa al pedido lo que dice Mercado Pago de su orden. Se puede repetir sin problema. */
async function aplicar(orden: any, ped: any, env: Entorno) {
  if (orden.external_reference !== ped.codigo) throw new Error(`La orden ${orden.id} no corresponde al pedido.`);
  const { status, status_detail: detalle } = orden;

  if (status === 'processed' && detalle === 'accredited') {
    await rpc('confirmar_pedido', {
      p_codigo: ped.codigo, p_orden: orden.id, p_monto: Number(orden.total_paid_amount ?? orden.total_amount),
    }, env);
  } else if (['refunded', 'charged_back'].includes(status) || detalle === 'partially_refunded') {
    await base(`pedidos?id=eq.${ped.id}`, env, {
      method: 'PATCH',
      body: JSON.stringify({
        estado: 'revisar',
        motivo: 'Mercado Pago informa una devolución o un reclamo. Revisá la venta y el stock.',
      }),
    });
  } else if (TERMINADAS.includes(status)) {
    await rpc('liberar_pedido', {
      p_pedido: ped.id,
      p_estado: status === 'failed' ? 'cancelado' : 'vencido',
      p_motivo: status === 'failed' ? 'El pago fue rechazado.' : 'No se completó el pago a tiempo.',
    }, env);
  } else if (status === 'processing') {
    // Mercado Pago lo está revisando: puede tardar hasta dos días y la pieza sigue apartada
    await base(`pedidos?id=eq.${ped.id}&estado=eq.pendiente`, env, {
      method: 'PATCH',
      body: JSON.stringify({ reserva_hasta: new Date(Date.now() + 48 * 3600_000).toISOString() }),
    });
  }
}

async function mp(ruta: string, env: Entorno, opciones: RequestInit = {}, clave?: string) {
  const respuesta = await fetch(`${MP}${ruta}`, {
    ...opciones,
    signal: AbortSignal.timeout(15_000),
    headers: {
      Authorization: `Bearer ${env.MP_ACCESS_TOKEN}`,
      'Content-Type': 'application/json',
      ...(clave ? { 'X-Idempotency-Key': clave } : {}),
    },
  });
  const datos = await respuesta.json().catch(() => ({}));
  if (!respuesta.ok) throw new Error(`Mercado Pago ${respuesta.status}: ${JSON.stringify(datos).slice(0, 500)}`);
  return datos;
}

async function base(ruta: string, env: Entorno, opciones: RequestInit = {}) {
  const clave = env.SUPABASE_SERVICE_ROLE_KEY ?? '';
  const respuesta = await fetch(`${env.SUPABASE_URL}/rest/v1/${ruta}`, {
    ...opciones,
    headers: { apikey: clave, Authorization: `Bearer ${clave}`, 'Content-Type': 'application/json' },
  });
  const texto = await respuesta.text();
  const datos = texto ? JSON.parse(texto) : null;
  if (!respuesta.ok) {
    // P0001 = mensajes escritos para la clienta en la migración 13 (ej: "se quedó sin stock")
    if (datos?.code === 'P0001') throw new ErrorVisible(datos.message, 409);
    throw new Error(`Base ${respuesta.status}: ${texto.slice(0, 500)}`);
  }
  return datos;
}

const rpc = (funcion: string, parametros: unknown, env: Entorno) =>
  base(`rpc/${funcion}`, env, { method: 'POST', body: JSON.stringify(parametros) });

async function hmac(secreto: string, texto: string): Promise<string> {
  const codificar = new TextEncoder();
  const clave = await crypto.subtle.importKey('raw', codificar.encode(secreto || '-'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const firma = await crypto.subtle.sign('HMAC', clave, codificar.encode(texto));
  return [...new Uint8Array(firma)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// Solo dentro de Supabase (las pruebas importan las funciones de arriba)
const deno = (globalThis as any).Deno;
if (deno?.serve) deno.serve((pedido: Request) => atender(pedido, deno.env.toObject()));
