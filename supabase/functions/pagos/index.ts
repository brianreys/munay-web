/**
 * MUNAY · Función `pagos` (Supabase Edge Function).
 *
 *   POST …/pagos/cotizar costo y plazo del envío según el código postal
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
 *   ZIPNOVA_TOKEN, ZIPNOVA_SECRET, ZIPNOVA_CUENTA   para cotizar envíos (y
 *                      ZIPNOVA_ORIGEN, opcional: id del domicilio de despacho).
 *                      Sin ellos, se ofrece solo Andreani.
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
    if (accion === 'cotizar') return responder(await cotizar(cuerpo, env));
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

const texto = (valor: unknown, largo: number) => (typeof valor === 'string' ? valor.trim().slice(0, largo) : '');

function validarItems(cuerpo: any): { variante: string; cantidad: number }[] {
  const items = Array.isArray(cuerpo.items) ? cuerpo.items : [];
  if (!items.length || items.length > 30) throw new ErrorVisible('El pedido no tiene productos.');
  for (const i of items) {
    if (!UUID.test(i?.variante ?? '') || !Number.isInteger(i?.cantidad) || i.cantidad < 1 || i.cantidad > 99) {
      throw new ErrorVisible('Hay una pieza con datos incorrectos. Volvé a armar el pedido.');
    }
  }
  return items.map((i: any) => ({ variante: i.variante, cantidad: i.cantidad }));
}

/** "B7000ABC" o "7000" → "7000" (vacío si no es un código postal argentino). */
export const codigoPostalCorto = (valor: unknown) => /^[A-Z]?(\d{4})(?:[A-Z]{3})?$/i.exec(texto(valor, 10))?.[1] ?? '';

/** Revisa y recorta lo que llega del navegador. */
export function validarCompra(cuerpo: any) {
  const items = validarItems(cuerpo);
  const c = cuerpo.datos ?? {};
  const datos = {
    nombre: texto(c.nombre, 100),
    email: texto(c.email, 128),
    telefono: texto(c.telefono, 30),
    entrega: texto(c.entrega, 20),
    direccion: texto(c.direccion, 200),
    localidad: texto(c.localidad, 80),
    provincia: texto(c.provincia, 60),
    codigoPostal: codigoPostalCorto(c.codigoPostal),
    documento: texto(c.documento, 15).replace(/\D/g, ''),
    nota: texto(c.nota, 500),
  };
  if (datos.nombre.length < 3) throw new ErrorVisible('Escribí tu nombre y apellido.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(datos.email)) throw new ErrorVisible('Revisá tu email: parece incompleto.');
  if (datos.telefono.replace(/\D/g, '').length < 8) throw new ErrorVisible('Revisá tu teléfono: faltan números.');
  if (!['tandil', 'retiro', 'envio'].includes(datos.entrega)) throw new ErrorVisible('Elegí cómo querés recibir el pedido.');
  if (datos.entrega !== 'retiro' && datos.direccion.length < 4) throw new ErrorVisible('Escribí la dirección de entrega.');
  if (datos.entrega === 'envio') {
    if (!datos.localidad || !datos.provincia) throw new ErrorVisible('Completá la localidad y la provincia.');
    if (!datos.codigoPostal) throw new ErrorVisible('Revisá el código postal: son 4 números.');
    if (datos.documento.length < 7) throw new ErrorVisible('Revisá el DNI de quien recibe: lo pide el correo.');
    if (datos.codigoPostal === CP_TANDIL) datos.entrega = 'tandil'; // en Tandil el envío es gratis
  }
  if (datos.entrega === 'tandil') Object.assign(datos, { localidad: 'Tandil', provincia: 'Buenos Aires', codigoPostal: '7000' });
  return { items, datos };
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

  // El costo del envío se vuelve a cotizar acá: el que manda la web solo se usa para comparar
  let envio = 0;
  let envioOpcion: Opcion | null = null;
  if (datos.entrega === 'envio') {
    const { opciones } = await cotizar({ items, destino: datos }, env);
    if (opciones.length) {
      envioOpcion = opciones.find((o) => o.id === cuerpo.envio?.id) ?? null;
      if (!envioOpcion || envioOpcion.precio !== cuerpo.envio?.precio) {
        throw new ErrorVisible('El costo del envío cambió. Volvé a calcularlo y elegí una opción.', 409);
      }
      envio = envioOpcion.precio;
    } else if (cuerpo.envio) {
      throw new ErrorVisible('No pudimos confirmar el costo del envío. Volvé a calcularlo.', 409);
    } else {
      datos.entrega = 'coordinar';
    }
  }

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
  const ped = await rpc('crear_pedido', { p_items: items, p_datos: { ...datos, envio, envioOpcion }, p_origen: huella, p_minutos: MINUTOS_DE_RESERVA }, env);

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

/* ----- Envíos (Andreani y Zipnova) ---------------------------------------------- */

const CP_TANDIL = '7000';
/** Embalaje estándar: cm y gramos. Confirmar con el paquete real. */
const PAQUETE = { length: 20, width: 15, height: 5, weight: 300 };

export type Opcion = { id: string; nombre: string; detalle: string; precio: number; llega: string | null };

/**
 * Precios finales de Andreani desde Tandil, según la provincia de destino.
 * Sacados a mano del cotizador (pymes.andreani.com/cotizador) el 28/12/2026 con
 * el paquete estándar; hasta 1 kg cuesta igual. Si Andreani aumenta, se cambian acá.
 */
const ANDREANI = [
  { provincias: ['Buenos Aires', 'Cordoba'], sucursal: 11_387, domicilio: 14_703 }, // CABA figura como Buenos Aires
  { provincias: ['Rio Negro'], sucursal: 12_493, domicilio: 16_028 },
];
/** Provincias sin confirmar: el precio más alto que vimos (Salta y Ushuaia), para no cobrar de menos. */
const ANDREANI_RESTO = { sucursal: 12_526, domicilio: 16_805 };

/**
 * Opciones de envío para un destino, de la más barata a la más cara. Si ningún
 * correo responde, la lista queda vacía: la web ofrece coordinarlo por email.
 */
async function cotizar(cuerpo: any, env: Entorno): Promise<{ opciones: Opcion[] }> {
  const items = validarItems(cuerpo);
  const destino = {
    zipcode: codigoPostalCorto(cuerpo.destino?.codigoPostal),
    city: texto(cuerpo.destino?.localidad, 80),
    state: texto(cuerpo.destino?.provincia, 60),
  };
  if (!destino.zipcode) throw new ErrorVisible('Revisá el código postal: son 4 números.');
  if (!destino.city || !destino.state) throw new ErrorVisible('Completá la localidad y la provincia.');
  if (destino.zipcode === CP_TANDIL) {
    return { opciones: [{ id: 'tandil', nombre: 'Envío en Tandil', detalle: 'Gratis', precio: 0, llega: null }] };
  }
  const listas = await Promise.all([cotizarAndreani(destino.zipcode), cotizarZipnova(items, destino, env)]);
  return { opciones: listas.flat().sort((a, b) => a.precio - b.precio) };
}

/** Precio de la tabla y sucursales de la lista pública de Andreani (no pide credenciales). */
async function cotizarAndreani(codigoPostal: string): Promise<Opcion[]> {
  try {
    const respuesta = await fetch('https://apis.andreani.com/v2/sucursales?canal=B2C', { signal: AbortSignal.timeout(6_000) });
    if (!respuesta.ok) throw new Error(`Andreani ${respuesta.status}`);
    return opcionesAndreani(await respuesta.json(), codigoPostal);
  } catch (error) {
    console.error('andreani:', error);
    return [];
  }
}

/** La sucursal que atiende el código postal y hasta dos más a menos de 15 km. */
export function opcionesAndreani(sucursales: any[] | null, codigoPostal: string): Opcion[] {
  const abiertas = (sucursales ?? []).filter((s) =>
    s.datosAdicionales?.entregaEnvios && s.direccion?.calle && s.direccion?.localidad && !/in house/i.test(s.descripcion));
  const asignada = abiertas.find((s) => s.codigosPostalesAtendidos?.includes(codigoPostal));
  if (!asignada) return []; // Andreani no informa cobertura para ese código postal

  const km = (s: any) => {
    if (s === asignada) return 0;
    const [a, b] = [asignada, s].map((x) => [Number(x.coordenadas?.latitud), Number(x.coordenadas?.longitud)]);
    if (![...a, ...b].every((n) => n)) return Infinity;
    return Math.hypot(a[0] - b[0], (a[1] - b[1]) * Math.cos((a[0] * Math.PI) / 180)) * 111;
  };
  const provincia = asignada.direccion.provincia;
  const { sucursal, domicilio } = ANDREANI.find((z) => z.provincias.includes(provincia)) ?? ANDREANI_RESTO;
  const direccion = (s: any) => [s.direccion.calle.trim(), s.direccion.numero !== '0' && s.direccion.numero].filter(Boolean).join(' ');
  const cercanas = abiertas.map((s) => ({ s, km: km(s) })).filter((x) => x.km < 15).sort((a, b) => a.km - b.km)
    // La lista de Andreani repite algunas direcciones
    .filter((x, i, todas) => todas.findIndex((y) => direccion(y.s) === direccion(x.s)) === i)
    .slice(0, 3);
  return [
    ...cercanas.map(({ s }) => ({
      id: `andreani:sucursal:${s.id}`,
      nombre: 'Retiro en sucursal',
      detalle: ['Andreani', direccion(s), s.direccion.localidad].join(' · '),
      precio: sucursal,
      llega: null,
    })),
    { id: 'andreani:domicilio', nombre: 'Entrega a domicilio', detalle: 'Andreani', precio: domicilio, llega: null },
  ];
}

async function cotizarZipnova(items: { variante: string; cantidad: number }[], destino: Record<string, string>, env: Entorno): Promise<Opcion[]> {
  if (!env.ZIPNOVA_TOKEN || !env.ZIPNOVA_SECRET || !env.ZIPNOVA_CUENTA) return [];
  try {
    // El seguro se calcula sobre el valor real de las piezas
    const filas = await base(`variantes?id=in.(${items.map((i) => i.variante).join(',')})&select=id,precio`, env);
    const precios = new Map((filas ?? []).map((f: any) => [f.id, Number(f.precio)]));
    const valor = items.reduce((suma, i) => suma + Number(precios.get(i.variante.toLowerCase()) ?? 0) * i.cantidad, 0);

    const respuesta = await fetch('https://api.zipnova.com.ar/v2/shipments/quote', {
      method: 'POST',
      signal: AbortSignal.timeout(6_000),
      headers: {
        Authorization: `Basic ${btoa(`${env.ZIPNOVA_TOKEN}:${env.ZIPNOVA_SECRET}`)}`,
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        account_id: Number(env.ZIPNOVA_CUENTA),
        ...(env.ZIPNOVA_ORIGEN ? { origin_id: Number(env.ZIPNOVA_ORIGEN) } : {}),
        source: 'munay-web',
        declared_value: valor,
        destination: destino,
        packages: [{ ...PAQUETE, classification_id: 'default', description_1: 'Bijouterie' }],
        pickup_points_limit: 3,
      }),
    });
    if (!respuesta.ok) throw new Error(`Zipnova ${respuesta.status}: ${(await respuesta.text()).slice(0, 500)}`);
    const cotizacion = await respuesta.json();
    // Queda en los registros de la función: qué correos ofrece la cuenta y por qué se descarta alguno
    console.log('zipnova:', JSON.stringify((cotizacion.all_results ?? []).map((r: any) => [
      r.carrier?.name, r.service_type?.code, r.logistic_type, r.amounts?.price_incl_tax, r.selectable ? 'ok' : r.impediments,
    ])));
    return leerOpciones(cotizacion);
  } catch (error) {
    console.error('zipnova:', error);
    return [];
  }
}

/** De la respuesta de Zipnova a lo que se muestra: cada correo con sus servicios, de la más barata a la más cara. */
export function leerOpciones(respuesta: any): Opcion[] {
  const opciones: Opcion[] = [];
  // El mismo correo y servicio puede venir varias veces (según cómo se despacha): queda el más barato
  const costo = (r: any) => Number(r?.amounts?.price_incl_tax) || Infinity;
  const vistos = new Set<string>();
  for (const r of [...(respuesta?.all_results ?? [])].sort((a, b) => costo(a) - costo(b))) {
    const precio = Math.ceil(Number(r?.amounts?.price_incl_tax));
    if (!r?.selectable || !(precio > 0)) continue;
    const comun = { precio, llega: r.delivery_time?.estimated_delivery ?? null };
    const id = `${r.service_type?.code}:${r.carrier?.id}`;
    if (vistos.has(id)) continue;
    vistos.add(id);
    const correo = r.carrier?.name ?? '';
    if (r.service_type?.code === 'pickup_point') {
      for (const p of r.pickup_points ?? []) {
        const l = p.location ?? {};
        opciones.push({
          ...comun,
          id: `${id}:${p.point_id}`,
          nombre: 'Retiro en sucursal',
          // La descripción suele repetir el correo: "Correo Argentino - Olavarria"
          detalle: [correo, (p.description ?? '').replace(`${correo} - `, ''), [l.street, l.street_number].filter(Boolean).join(' '), l.city].filter(Boolean).join(' · '),
        });
      }
    } else {
      opciones.push({ ...comun, id, nombre: r.service_type?.name || 'Envío a domicilio', detalle: correo });
    }
  }
  return opciones.sort((a, b) => a.precio - b.precio);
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
    envioNombre: ped.envio_opcion ? `${ped.envio_opcion.nombre} (${ped.envio_opcion.detalle.split(' · ')[0]})` : '',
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
    // En cuotas, lo pagado puede incluir el interés de la tarjeta: eso no es plata de más para Munay
    const valor = Number(orden.total_amount);
    const pagado = Number(orden.total_paid_amount ?? orden.total_amount);
    await rpc('confirmar_pedido', {
      p_codigo: ped.codigo, p_orden: orden.id, p_monto: pagado > valor ? valor : pagado,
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
