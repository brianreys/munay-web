/**
 * MUNAY · Función `pagos` (Supabase Edge Function).
 *
 *   POST …/pagos/cotizar costo y plazo del envío según el código postal
 *   POST …/pagos/cuotas  cuánto sale cada cuota de un importe, según Mercado Pago
 *   POST …/pagos/crear   la web inicia una compra → { codigo, url } para pagar. Con
 *                        transferencia o efectivo no hay url: el pedido queda "a_cobrar"
 *   POST …/pagos/estado  la web consulta un pedido por su código privado
 *   POST …/pagos/arrepentimiento  botón de arrepentimiento: registra el pedido de cancelación
 *   POST …/pagos/aviso   Mercado Pago avisa que algo cambió (webhook)
 *   POST …/pagos/avisar  el panel manda el email del estado actual (solo administradoras)
 *   POST …/pagos/editar  el panel corrige los datos de quien compró (solo administradoras)
 *   POST …/pagos/envio   el panel crea el envío en Zipnova, lo actualiza o baja la etiqueta
 *                        (solo administradoras)
 *   POST …/pagos/zipnova Zipnova avisa que un envío cambió de estado (webhook «status»)
 *
 * Secretos (Supabase → Edge Functions → Secrets). Nunca van en el código:
 *   MP_ACCESS_TOKEN    Access Token de la aplicación de Mercado Pago
 *   MP_FIRMA_SECRETA   clave secreta de la sección Webhooks
 *   ORIGENES           webs que pueden usarla, separadas por coma
 *                      (ej: https://munaypiezas.com.ar,http://localhost:5173)
 *   MP_CUOTAS          opcional: máximo de cuotas (1 a 36)
 *   ZIPNOVA_TOKEN, ZIPNOVA_SECRET, ZIPNOVA_CUENTA   para cotizar y crear envíos (y
 *                      ZIPNOVA_ORIGEN, opcional: id del domicilio de despacho).
 *                      Sin ellos, el envío queda a coordinar.
 *   ANDREANI           opcional: "si" para ofrecer también Andreani, con la tabla de precios
 *   RESEND_API_KEY     para mandar emails (resend.com). Sin ella no se manda ninguno
 *   EMAIL_REMITENTE    ej: Pedidos Munay <pedidos@munaypiezas.com.ar>
 *   EMAIL_AVISOS       casilla de Munay: recibe las ventas y las respuestas de la gente
 *   WEB                opcional: web de los links de los emails (si no, la primera de ORIGENES)
 * SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY los pone Supabase.
 *
 * Reglas: los precios salen de la base, nunca del navegador; y un pedido solo
 * se da por pagado con lo que responde Mercado Pago al consultarle la orden.
 *
 * No usa librerías, así se puede pegar tal cual en el editor de Supabase.
 */

const MP = 'https://api.mercadopago.com/v1/orders';
const MINUTOS_PARA_PAGAR = 15;
/** La reserva dura un poco más que la orden: un pago de último momento no se queda sin pieza. */
const MINUTOS_DE_RESERVA = 20;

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
  if (accion === 'zipnova') return atenderZipnova(pedido, env);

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
    if (accion === 'cuotas') return responder(await cuotas(cuerpo, env));
    if (accion === 'crear') return responder(await crear(cuerpo, origen, pedido, env));
    if (accion === 'estado') return responder(await estado(cuerpo, env));
    if (accion === 'arrepentimiento') return responder(await arrepentimiento(cuerpo, env));
    if (accion === 'avisar') return responder(await avisar(cuerpo, pedido, env));
    if (accion === 'editar') return responder(await editar(cuerpo, pedido, env));
    if (accion === 'envio') return responder(await gestionarEnvio(cuerpo, pedido, env));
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
    direccion: '',
    localidad: texto(c.localidad, 80),
    provincia: texto(c.provincia, 60),
    codigoPostal: codigoPostalCorto(c.codigoPostal),
    documento: texto(c.documento, 15).replace(/\D/g, ''),
    nota: texto(c.nota, 500),
  };
  const calle = texto(c.calle, 100);
  const numero = texto(c.numero, 15);
  validarNombre(datos.nombre);
  validarContacto(datos);
  if (!['tandil', 'retiro', 'envio'].includes(datos.entrega)) throw new ErrorVisible('Elegí cómo querés recibir el pedido.');
  if (datos.entrega === 'envio') {
    validarDestino(datos);
    validarDocumento(datos.documento);
    if (datos.codigoPostal === CP_TANDIL) datos.entrega = 'tandil'; // en Tandil el envío es gratis
  }
  if (datos.entrega === 'tandil') Object.assign(datos, { localidad: 'Tandil', provincia: 'Buenos Aires', codigoPostal: '7000' });
  // Para retirar (en Tandil o en una sucursal del correo) no hace falta la dirección
  let domicilio = null; // la calle y el número por separado: así los pide el correo
  if (datos.entrega === 'tandil' || (datos.entrega === 'envio' && !esSucursal(cuerpo.envio?.id))) {
    validarCalle(calle, numero);
    domicilio = { calle, numero, piso: texto(c.piso, 40) };
    datos.direccion = [`${calle} ${numero}`, domicilio.piso].filter(Boolean).join(', ');
  }
  const medio = MEDIOS[cuerpo.medio ?? 'mercadopago'];
  if (!medio) throw new ErrorVisible('Elegí cómo querés pagar.');
  if (medio === 'Efectivo' && datos.entrega !== 'retiro') throw new ErrorVisible('El pago en efectivo es solo para retirar en Tandil.');
  return { items, datos, domicilio, medio };
}

/** Lo que manda la web → como figura en Ventas. */
const MEDIOS: Record<string, string> = { mercadopago: 'Mercado Pago', transferencia: 'Transferencia', efectivo: 'Efectivo' };
/** El mismo que el de la web (src/config.js). */
const ALIAS = 'MUNAY.PIEZAS';
const TITULAR_ALIAS = 'FIORELLA LA BARBERA';

function validarNombre(nombre: string) {
  if (!/\S{2,}\s+\S{2,}/.test(nombre)) throw new ErrorVisible('Escribí tu nombre y apellido.');
}

function validarDocumento(documento: string) {
  if (!/^\d{7,8}$/.test(documento)) throw new ErrorVisible('Revisá el DNI de quien recibe: son 7 u 8 números.');
}

function validarContacto({ email, telefono }: { email: string; telefono: string }) {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw new ErrorVisible('Revisá tu email: parece incompleto.');
  const digitos = telefono.replace(/\D/g, '').length;
  if (digitos < 10 || digitos > 15) throw new ErrorVisible('Revisá tu teléfono: va con código de área, 10 números en total.');
}

function validarCalle(calle: string, numero: string) {
  if (calle.length < 2) throw new ErrorVisible('Escribí la calle de entrega.');
  if (!/\d|^s\/?n$/i.test(numero)) throw new ErrorVisible('Escribí el número de la dirección (o S/N si no tiene).');
}

const PROVINCIAS = ['Buenos Aires', 'Capital Federal', 'Catamarca', 'Chaco', 'Chubut', 'Córdoba', 'Corrientes', 'Entre Ríos',
  'Formosa', 'Jujuy', 'La Pampa', 'La Rioja', 'Mendoza', 'Misiones', 'Neuquén', 'Río Negro', 'Salta', 'San Juan', 'San Luis',
  'Santa Cruz', 'Santa Fe', 'Santiago del Estero', 'Tierra del Fuego', 'Tucumán'];

/**
 * Zipnova no valida el destino: con un código postal inventado cotiza igual, a
 * otra ciudad. La web además revisa que el código exista (public/cp).
 */
function validarDestino({ codigoPostal: cp, localidad, provincia }: { codigoPostal: string; localidad: string; provincia: string }) {
  if (!cp || cp < '1000' || cp > '9431') throw new ErrorVisible('Revisá el código postal: no existe.');
  if (!localidad || !PROVINCIAS.includes(provincia)) throw new ErrorVisible('Completá la localidad y la provincia.');
  if ((provincia === 'Capital Federal') !== (cp < '1500')) throw new ErrorVisible('El código postal no corresponde a esa provincia.');
}

const esSucursal = (id: unknown) => /^pickup_point:|^andreani:sucursal:/.test(String(id ?? ''));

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
  const { items, datos, domicilio, medio } = validarCompra(cuerpo);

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
  const pedidoNuevo = { p_items: items, p_datos: { ...datos, envio, envioOpcion: envioOpcion && { ...envioOpcion, domicilio } }, p_origen: huella };

  // Transferencia o efectivo: las piezas quedan apartadas y se cobra desde el panel
  if (medio !== 'Mercado Pago') {
    const aCobrar = await rpc('crear_pedido_a_cobrar', { ...pedidoNuevo, p_medio: medio }, env);
    await avisarCompra(aCobrar, env);
    return { codigo: aCobrar.codigo, numero: aCobrar.numero };
  }
  const ped = await rpc('crear_pedido', { ...pedidoNuevo, p_minutos: MINUTOS_DE_RESERVA }, env);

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

/* ----- Cuotas -------------------------------------------------------------------- */

export type Cuota = { cuotas: number; valor: number; total: number; cft: string; tea: string };
const cuotasGuardadas = new Map<number, { hasta: number; lista: Cuota[] }>();

/** De la respuesta de Mercado Pago a lo que se muestra. El CFT y la TEA vienen juntos en una etiqueta. */
export function leerCuotas(respuesta: any, maximo = 0): Cuota[] {
  const planes = (Array.isArray(respuesta) ? respuesta : []).map((r: any) => r?.payer_costs ?? []);
  const plan = planes.sort((a, b) => b.length - a.length)[0] ?? [];
  return plan.map((c: any) => {
    const [, cft = '', tea = ''] = /CFT_([\d.,]+%)\|TEA_([\d.,]+%)/.exec((c.labels ?? []).join(' ')) ?? [];
    return { cuotas: Number(c.installments), valor: Number(c.installment_amount), total: Number(c.total_amount), cft, tea };
  }).filter((c: Cuota) => c.cuotas > 0 && c.valor > 0 && c.total > 0 && (!maximo || c.cuotas <= maximo))
    .sort((a: Cuota, b: Cuota) => a.cuotas - b.cuotas);
}

/** Las cuotas de una Visa de crédito. Si Mercado Pago no responde, la lista queda vacía y la web no las muestra. */
async function cuotas(cuerpo: any, env: Entorno): Promise<{ cuotas: Cuota[] }> {
  const monto = Math.round(Number(cuerpo.monto) * 100) / 100;
  if (!(monto >= 1 && monto <= 10_000_000)) throw new ErrorVisible('Ese importe no es válido.');
  const guardada = cuotasGuardadas.get(monto);
  if (guardada && guardada.hasta > Date.now()) return { cuotas: guardada.lista };
  try {
    const respuesta = await fetch(`https://api.mercadopago.com/v1/payment_methods/installments?amount=${monto}&payment_method_id=visa`, {
      signal: AbortSignal.timeout(6_000),
      headers: { Authorization: `Bearer ${env.MP_ACCESS_TOKEN}` },
    });
    if (!respuesta.ok) throw new Error(`Mercado Pago ${respuesta.status}: ${(await respuesta.text()).slice(0, 300)}`);
    const lista = leerCuotas(await respuesta.json(), Number(env.MP_CUOTAS) || 0);
    if (cuotasGuardadas.size > 500) cuotasGuardadas.clear();
    if (lista.length) cuotasGuardadas.set(monto, { hasta: Date.now() + 6 * 3600_000, lista });
    return { cuotas: lista };
  } catch (error) {
    console.error('cuotas:', error);
    return { cuotas: [] };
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
/** Peso en gramos del paquete cerrado con 1, 2, 3, 4 y 5 piezas. */
const PESOS = [500, 500, 700, 800, 1000];
/** Medidas (cm) y peso del paquete según cuántas piezas lleva. Con más de 5, la caja grande. */
export const paqueteDe = (piezas: number) => (piezas <= PESOS.length
  ? { length: 20, width: 10, height: 5, weight: PESOS[piezas - 1] }
  : { length: 20, width: 10, height: 10, weight: 1500 });

/** `tipo` le dice a la web si hace falta pedir la dirección; `despacho` es cómo se entrega el paquete al correo (Zipnova). */
export type Opcion = { id: string; tipo: 'sucursal' | 'domicilio'; nombre: string; detalle: string; precio: number; llega: string | null; despacho?: string };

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
  validarDestino({ codigoPostal: destino.zipcode, localidad: destino.city, provincia: destino.state });
  if (destino.zipcode === CP_TANDIL) {
    return { opciones: [{ id: 'tandil', tipo: 'domicilio', nombre: 'Envío en Tandil', detalle: 'Gratis', precio: 0, llega: null }] };
  }
  const listas = await Promise.all([
    cotizarZipnova(items, destino, env),
    env.ANDREANI === 'si' ? cotizarAndreani(destino.zipcode) : [], // apagado hasta tener sus precios automáticos
  ]);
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
      tipo: 'sucursal' as const,
      nombre: 'Retiro en sucursal',
      detalle: ['Andreani', direccion(s), s.direccion.localidad].join(' · '),
      precio: sucursal,
      llega: null,
    })),
    { id: 'andreani:domicilio', tipo: 'domicilio', nombre: 'Entrega a domicilio', detalle: 'Andreani', precio: domicilio, llega: null },
  ];
}

async function cotizarZipnova(items: { variante: string; cantidad: number }[], destino: Record<string, string>, env: Entorno): Promise<Opcion[]> {
  if (!env.ZIPNOVA_TOKEN || !env.ZIPNOVA_SECRET || !env.ZIPNOVA_CUENTA) return [];
  try {
    // El seguro se calcula sobre el valor real de las piezas
    const filas = await base(`variantes?id=in.(${items.map((i) => i.variante).join(',')})&select=id,precio`, env);
    const precios = new Map((filas ?? []).map((f: any) => [f.id, Number(f.precio)]));
    const valor = items.reduce((suma, i) => suma + Number(precios.get(i.variante.toLowerCase()) ?? 0) * i.cantidad, 0);

    const cotizacion = await zipnova('/quote', env, 6_000, {
      account_id: Number(env.ZIPNOVA_CUENTA),
      ...(env.ZIPNOVA_ORIGEN ? { origin_id: Number(env.ZIPNOVA_ORIGEN) } : {}),
      source: 'munay-web',
      declared_value: valor,
      destination: destino,
      packages: [paqueteZipnova(items)],
      pickup_points_limit: 3,
    });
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

const paqueteZipnova = (items: { cantidad: number }[]) =>
  ({ ...paqueteDe(items.reduce((suma, i) => suma + i.cantidad, 0)), classification_id: 'default', description_1: 'Bijouterie' });

class ErrorZipnova extends Error {
  constructor(public status: number, public detalle: string) {
    super(`Zipnova ${status}: ${detalle}`);
  }
}

/** Con `cuerpo` es un POST; sin él, un GET. */
async function zipnova(ruta: string, env: Entorno, espera: number, cuerpo?: unknown) {
  const respuesta = await fetch(`https://api.zipnova.com.ar/v2/shipments${ruta}`, {
    ...(cuerpo ? { method: 'POST', body: JSON.stringify(cuerpo) } : {}),
    signal: AbortSignal.timeout(espera),
    headers: {
      Authorization: `Basic ${btoa(`${env.ZIPNOVA_TOKEN}:${env.ZIPNOVA_SECRET}`)}`,
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
  });
  if (!respuesta.ok) throw new ErrorZipnova(respuesta.status, (await respuesta.text()).slice(0, 500));
  return respuesta.json();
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
    const comun = { precio, llega: r.delivery_time?.estimated_delivery ?? null, despacho: r.logistic_type };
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
          tipo: 'sucursal',
          nombre: 'Retiro en sucursal',
          // La descripción suele repetir el correo: "Correo Argentino - Olavarria"
          detalle: [correo, (p.description ?? '').replace(`${correo} - `, ''), [l.street, l.street_number].filter(Boolean).join(' '), l.city].filter(Boolean).join(' · '),
        });
      }
    } else {
      opciones.push({ ...comun, id, tipo: 'domicilio', nombre: r.service_type?.name || 'Envío a domicilio', detalle: correo });
    }
  }
  return opciones.sort((a, b) => a.precio - b.precio);
}

/* ----- Envíos creados en Zipnova --------------------------------------------------- */

/** Lo que se guarda del envío, dentro de `pedidos.envio_opcion`. */
const guiaDe = (e: any) => ({ id: e.id, estado: e.status, nombre: e.status_name ?? e.status, costo: Number(e.price_incl_tax) || null });

/** Estados de Zipnova que hacen avanzar el pedido. Los demás solo se muestran en el panel. */
const EN_CAMINO = ['shipped', 'in_transit_to_crossdock', 'admitted', 'xd_pending', 'crossdock', 'in_transit_to_carrier',
  'received_by_carrier', 'in_transit', 'delivery_attempt', 'out_for_delivery', 'available_for_pickup'];
const ENTREGADOS = ['delivered', 'delivered_with_damage'];
/** El envío ya no sirve: se puede crear otro. */
const ANULADOS = ['cancelled', 'expired'];

/** Cuerpo para crear el envío: lo mismo que se cotizó y se cobró. */
export function armarEnvio(ped: any, env: Entorno) {
  const opcion = ped.envio_opcion ?? {};
  const [servicio, correo, punto] = String(opcion.id ?? '').split(':');
  if (ped.entrega !== 'envio' || !/^\d+$/.test(correo ?? '')) throw new ErrorVisible('Este pedido no va por Zipnova.', 409);
  if (servicio !== 'pickup_point' && !opcion.domicilio) {
    throw new ErrorVisible('Este pedido es anterior a los envíos automáticos. Cargalo a mano en Zipnova.', 409);
  }
  return {
    account_id: Number(env.ZIPNOVA_CUENTA),
    origin_id: env.ZIPNOVA_ORIGEN || 'auto',
    // El número se repite entre el proyecto de pruebas y el real; con el código, no
    external_id: `munay-${ped.numero}-${ped.codigo.slice(0, 8)}`,
    prevent_duplicates: true,
    source: 'munay-web',
    service_type: servicio,
    carrier_id: Number(correo),
    ...(opcion.despacho ? { logistic_type: opcion.despacho } : {}),
    declared_value: ped.items.reduce((suma: number, i: any) => suma + Number(i.precio_unitario) * i.cantidad, 0),
    destination: {
      name: ped.nombre,
      document: ped.documento,
      email: ped.email,
      phone: ped.telefono,
      ...(servicio === 'pickup_point' ? { point_id: Number(punto) } : {
        street: opcion.domicilio.calle,
        street_number: opcion.domicilio.numero,
        street_extras: opcion.domicilio.piso,
        city: ped.localidad,
        state: ped.provincia,
        zipcode: ped.codigo_postal,
      }),
    },
    packages: [paqueteZipnova(ped.items)],
  };
}

/**
 * Desde el panel: corrige los datos que lleguen (nombre, DNI, email, teléfono o
 * dirección). La localidad, el código postal y la sucursal no se tocan, porque
 * definen el costo que ya se pagó.
 */
async function editar(cuerpo: any, pedido: Request, env: Entorno) {
  if (!CODIGO.test(cuerpo.codigo ?? '')) throw new ErrorVisible('No encontramos ese pedido.', 404);
  await exigirAdmin(pedido, env);
  const ped = await rpc('pedido_completo', { p_codigo: cuerpo.codigo }, env);
  if (!ped) throw new ErrorVisible('No encontramos ese pedido.', 404);
  if (!['revisar', 'a_cobrar', 'pagado', 'preparado', 'enviado'].includes(ped.estado)) throw new ErrorVisible('Los datos de este pedido ya no se pueden cambiar.', 409);

  const d = cuerpo.datos ?? {};
  const cambios: Record<string, any> = {
    nombre: texto(d.nombre ?? ped.nombre, 100),
    documento: texto(d.documento ?? ped.documento, 15).replace(/\D/g, ''),
    email: texto(d.email ?? ped.email, 128).toLowerCase(),
    telefono: texto(d.telefono ?? ped.telefono, 30),
    direccion: ped.direccion,
  };
  validarNombre(cambios.nombre);
  validarContacto(cambios as { email: string; telefono: string });
  if (ped.documento) validarDocumento(cambios.documento);
  if (ped.envio_opcion?.domicilio && d.calle !== undefined) {
    const domicilio = { calle: texto(d.calle, 100), numero: texto(d.numero, 15), piso: texto(d.piso, 40) };
    validarCalle(domicilio.calle, domicilio.numero);
    cambios.direccion = [`${domicilio.calle} ${domicilio.numero}`, domicilio.piso].filter(Boolean).join(', ');
    cambios.envio_opcion = { ...ped.envio_opcion, domicilio };
  } else if (ped.direccion && d.direccion !== undefined) {
    cambios.direccion = texto(d.direccion, 160);
    if (!/\S{2,}/.test(cambios.direccion)) throw new ErrorVisible('Escribí la dirección de entrega.');
  }

  // El correo ya tiene estos datos: cambiarlos solo acá haría creer que se corrigieron
  if (['nombre', 'documento', 'telefono', 'direccion'].some((c) => cambios[c] !== ped[c])) {
    const guia = ped.envio_opcion?.guia;
    if (ped.estado === 'enviado') throw new ErrorVisible('El pedido ya se despachó: solo se puede cambiar el email.', 409);
    if (guia && !ANULADOS.includes(guia.estado)) {
      throw new ErrorVisible('El envío ya está creado en Zipnova con los datos anteriores. Anulalo ahí, tocá «Actualizar envío» y después cambiá los datos.', 409);
    }
  }
  await base(`pedidos?id=eq.${ped.id}`, env, { method: 'PATCH', body: JSON.stringify(cambios) });
  return { guardado: true };
}

/** Desde el panel. `hacer`: "crear" (descuenta del saldo de Zipnova), "actualizar" o "etiqueta". */
async function gestionarEnvio(cuerpo: any, pedido: Request, env: Entorno) {
  if (!CODIGO.test(cuerpo.codigo ?? '')) throw new ErrorVisible('No encontramos ese pedido.', 404);
  await exigirAdmin(pedido, env);
  if (!env.ZIPNOVA_TOKEN || !env.ZIPNOVA_SECRET || !env.ZIPNOVA_CUENTA) throw new ErrorVisible('Zipnova todavía no está configurado.', 409);
  const ped = await rpc('pedido_completo', { p_codigo: cuerpo.codigo }, env);
  if (!ped) throw new ErrorVisible('No encontramos ese pedido.', 404);
  const guia = ped.envio_opcion?.guia;

  try {
    if (cuerpo.hacer === 'crear') {
      if (!ped.pagado_en || !['pagado', 'preparado'].includes(ped.estado)) throw new ErrorVisible('Solo se crea el envío de un pedido pagado y sin despachar.', 409);
      // Si ya hay uno vigente, no se paga otro
      const vigente = guia && await zipnova(`/${guia.id}`, env, 10_000);
      const envio = vigente && !ANULADOS.includes(vigente.status) ? vigente : await zipnova('', env, 25_000, armarEnvio(ped, env));
      return { guia: await anotarEnvio(ped, envio, env) };
    }
    if (!guia) throw new ErrorVisible('Este pedido todavía no tiene un envío creado.', 409);
    if (cuerpo.hacer === 'actualizar') return { guia: await anotarEnvio(ped, await zipnova(`/${guia.id}`, env, 10_000), env) };
    if (cuerpo.hacer === 'etiqueta') {
      const etiqueta = pdfDe(await zipnova(`/${guia.id}/label.pdf`, env, 20_000));
      if (!etiqueta) throw new ErrorVisible('Zipnova no devolvió la etiqueta. Bajala desde su web.', 502);
      // No todos los correos usan guía de despacho
      const documento = await zipnova(`/${guia.id}/document.pdf`, env, 10_000).then(pdfDe).catch(() => null);
      return { etiqueta, documento };
    }
  } catch (error) {
    if (error instanceof ErrorVisible) throw error;
    console.error('zipnova:', error);
    if (error instanceof ErrorZipnova) {
      if (error.status === 409) throw new ErrorVisible('Zipnova todavía lo está procesando. Probá de nuevo en un minuto. Si sigue igual, revisá que tengas saldo.', 409);
      throw new ErrorVisible(`Zipnova rechazó el pedido: ${error.detalle.slice(0, 300)}`, 502);
    }
    throw new ErrorVisible('No pudimos conectar con Zipnova. Probá de nuevo: si el envío llegó a crearse, no se duplica.', 502);
  }
  throw new ErrorVisible('No existe.', 404);
}

/** El PDF viene en base64 dentro de la respuesta ("JVBER" = "%PDF"). */
const pdfDe = (respuesta: any): string | null =>
  Object.values({ ...respuesta, ...respuesta?.data }).find((v): v is string => typeof v === 'string' && v.startsWith('JVBER')) ?? null;

/** Guarda cómo está el envío y, si avanzó, pasa el pedido a enviado o entregado y le avisa a quien compró. */
async function anotarEnvio(ped: any, envio: any, env: Entorno) {
  const guia = guiaDe(envio);
  await base(`pedidos?id=eq.${ped.id}`, env, {
    method: 'PATCH',
    body: JSON.stringify({ envio_opcion: { ...ped.envio_opcion, guia }, ...(envio.tracking ? { seguimiento: envio.tracking } : {}) }),
  });

  const estado = ENTREGADOS.includes(guia.estado) ? 'entregado' : EN_CAMINO.includes(guia.estado) ? 'enviado' : null;
  if (!estado) return guia;
  // Nunca hacia atrás, y solo una vez aunque lleguen dos avisos juntos
  const previos = estado === 'entregado' ? 'pagado,preparado,enviado' : 'pagado,preparado';
  const avanzo = await base(`pedidos?id=eq.${ped.id}&estado=in.(${previos})`, env, {
    method: 'PATCH',
    body: JSON.stringify({ estado, [`${estado}_en`]: new Date().toISOString() }),
    headers: { Prefer: 'return=representation' },
  });
  if (avanzo?.length && emailsListos(env)) {
    try {
      const actual = await rpc('pedido_completo', { p_codigo: ped.codigo }, env);
      await unaSolaVez(actual, estado, env, () => mandarAClienta(actual, env));
    } catch (error) {
      console.error(`email ${estado}:`, error); // desde el panel se puede mandar de nuevo
    }
  }
  return guia;
}

/**
 * Zipnova no firma sus avisos: del contenido solo se usa el número de envío, y
 * el estado se le pregunta a Zipnova con la clave de la cuenta.
 */
async function atenderZipnova(pedido: Request, env: Entorno): Promise<Response> {
  if (pedido.method !== 'POST') return new Response('Método no permitido', { status: 405 });
  try {
    const id = Number((await pedido.json().catch(() => null))?.data?.shipment_id);
    if (!Number.isSafeInteger(id) || id <= 0) return new Response('Sin envío', { status: 200 });
    const [encontrado] = (await base(`pedidos?envio_opcion->guia->>id=eq.${id}&select=codigo`, env)) ?? [];
    if (!encontrado) return new Response('Envío desconocido', { status: 200 }); // cargado a mano, o de otra web
    const ped = await rpc('pedido_completo', { p_codigo: encontrado.codigo }, env);
    await anotarEnvio(ped, await zipnova(`/${id}`, env, 10_000), env);
    return new Response('ok', { status: 200 });
  } catch (error) {
    console.error('aviso de zipnova:', error);
    return new Response('Error', { status: 500 }); // Zipnova vuelve a intentar cada hora
  }
}

/* ----- Estado ---------------------------------------------------------------- */

/**
 * Cómo viene el pago de una orden que sigue abierta. Con una tarjeta rechazada, Mercado Pago
 * la deja abierta para probar con otro medio: lo que cuenta es el último intento.
 */
function situacionPago(orden: any): 'sin_pagar' | 'rechazado' | 'en_revision' {
  const intentos = orden.transactions?.payments ?? [];
  const ultimo = intentos[intentos.length - 1]?.status;
  if (orden.status === 'processing' || ultimo === 'processing') return 'en_revision';
  return ultimo === 'failed' || ultimo === 'rejected' ? 'rechazado' : 'sin_pagar';
}

async function estado(cuerpo: any, env: Entorno) {
  if (!CODIGO.test(cuerpo.codigo ?? '')) throw new ErrorVisible('No encontramos ese pedido.', 404);
  let ped = await rpc('pedido_completo', { p_codigo: cuerpo.codigo }, env);
  if (!ped) throw new ErrorVisible('No encontramos ese pedido.', 404);

  // Si el aviso de Mercado Pago todavía no llegó, se le pregunta directamente
  let pago = '';
  let pagar = '';
  if (ped.estado === 'pendiente' && ped.mp_orden) {
    try {
      const orden = await mp(`/${ped.mp_orden}`, env);
      await aplicar(orden, ped, env);
      pago = situacionPago(orden);
      pagar = pago === 'en_revision' ? '' : orden.checkout_url ?? '';
      ped = await rpc('pedido_completo', { p_codigo: cuerpo.codigo }, env);
    } catch (error) {
      console.error('No se pudo consultar la orden:', error);
    }
  }

  // Si el email de la compra no salió en su momento, se intenta de nuevo. Lo cobrado desde el
  // panel (sin orden de Mercado Pago) se avisa desde ahí
  const reciente = (fecha: string) => Date.now() - Date.parse(fecha) < 24 * 3600_000;
  if ((ped.estado === 'pagado' && ped.mp_orden && reciente(ped.pagado_en)) || (ped.estado === 'a_cobrar' && reciente(ped.creado_en))) {
    await avisarCompra(ped, env);
  }

  // Sin dirección, teléfono ni email: el link puede terminar compartido
  return {
    numero: ped.numero,
    estado: ped.estado,
    ...(ped.estado === 'pendiente' ? { pago, pagar } : {}),
    pagado: Boolean(ped.pagado_en),
    medioPago: ped.medio_pago ?? 'Mercado Pago',
    entrega: ped.entrega,
    envio: Number(ped.envio),
    envioNombre: nombreEnvio(ped),
    sucursal: sucursalDe(ped),
    seguimiento: ped.seguimiento ?? '',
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

    const encontrados = await base(`pedidos?mp_orden=eq.${id.toUpperCase()}&select=id,codigo,estado,pagado_en,mp_orden,envio_opcion`, env);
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

/* ----- Emails --------------------------------------------------------------------- */

const pesos = (n: unknown) => `$${Number(n).toLocaleString('es-AR', { maximumFractionDigits: 2 })}`;
const escapar = (t: unknown) => String(t ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const nombreEnvio = (ped: any) => (ped.envio_opcion ? `${ped.envio_opcion.nombre} (${ped.envio_opcion.detalle.split(' · ')[0]})` : '');
/** "Olavarria · Gral Paz 2973 · Olavarria", o vacío si es a domicilio. */
const sucursalDe = (ped: any) => (esSucursal(ped.envio_opcion?.id) ? ped.envio_opcion.detalle.split(' · ').slice(1).join(' · ') : '');

/** Asunto, título y texto del email a la clienta según el estado. null = ese estado no se avisa. */
export function textoAviso(ped: any): { asunto: string; titulo: string; texto: string; extra?: string } | null {
  const n = `Pedido #${ped.numero}`;
  const sucursal = sucursalDe(ped);
  if (ped.estado === 'a_cobrar') {
    const entrega: Record<string, string> = {
      retiro: 'Te escribimos para coordinar la entrega en Tandil.',
      coordinar: 'El costo del envío no está incluido: te escribimos para coordinarlo.',
    };
    return { asunto: `Recibimos tu pedido · ${n}`, titulo: '¡Gracias por tu pedido!', texto: 'Te guardamos las piezas.',
      extra: recuadroPago(ped, entrega[ped.entrega] ?? '') };
  }
  if (ped.estado === 'pagado') {
    const sigue: Record<string, string> = {
      retiro: 'Estamos preparando tu pedido. Te contactaremos para coordinar el retiro en un plazo máximo de un día hábil.',
      tandil: 'Estamos preparando tu pedido. Te contactaremos para coordinar el envío en un plazo máximo de un día hábil.',
      coordinar: 'Estamos preparando tu pedido. El costo del envío no está incluido: te contactaremos para coordinarlo en un plazo máximo de un día hábil.',
    };
    return { asunto: `Recibimos tu compra · ${n}`, titulo: '¡Gracias por tu compra!',
      texto: `Recibimos tu pago. ${sigue[ped.entrega] ?? 'Estamos preparando tu pedido. Te avisamos por email cuando lo despachemos.'}` };
  }
  if (ped.estado === 'preparado' && ped.entrega === 'retiro') {
    return { asunto: `Listo para retirar · ${n}`, titulo: 'Tu pedido está listo', texto: 'Ya podés retirarlo en Tandil. Escribinos y coordinamos el día y el lugar.' };
  }
  if (ped.estado === 'enviado') {
    return { asunto: `En camino · ${n}`, titulo: 'Tu pedido está en camino',
      texto: sucursal ? 'Ya lo despachamos. Cuando llegue a la sucursal, retiralo con tu DNI.' : 'Ya lo despachamos.' };
  }
  if (ped.estado === 'entregado') {
    return { asunto: `Entregado · ${n}`, titulo: 'Tu pedido fue entregado', texto: '¡Que lo disfrutes! Si algo no está bien, escribinos y lo resolvemos.' };
  }
  return null;
}

const direccionWeb = (env: Entorno) => (env.WEB || (env.ORIGENES ?? '').split(',')[0]).trim().replace(/\/$/, '');

/** Cómo y dónde se entrega, debajo del costo del envío. */
function detalleEntrega(ped: any): string {
  if (ped.entrega === 'retiro') return 'Retiro en Tandil';
  const sucursal = sucursalDe(ped);
  if (sucursal) return `Retiro en sucursal ${ped.envio_opcion.detalle.split(' · ')[0]}: ${sucursal.replaceAll(' · ', ' - ')}`;
  return `Envío a domicilio: ${[ped.direccion, ped.localidad].filter(Boolean).join(' - ')}`;
}

/* Los emails se ven como la web: mismos colores y tipografía. Los correos que no cargan
   tipografías de internet (Gmail, por ejemplo) usan la más parecida que tenga el aparato. */
const LETRA = "Jost,'Century Gothic',Helvetica,Arial,sans-serif";
const LINEA = '1px solid #ebe5e3';
/** El mismo que el de la web (src/config.js). */
const WHATSAPP = '5492266525892';
const botonEmail = (textoBoton: string, link: string) => `<a href="${escapar(link)}" style="display:inline-block;padding:15px 28px;border-radius:2px;background:#63382c;color:#e4ccbf;font-size:13px;font-weight:400;letter-spacing:0.14em;text-transform:uppercase;text-decoration:none">${escapar(textoBoton)}</a>`;

/** Cómo se paga un pedido en efectivo o por transferencia: igual que en la página del pedido. */
function recuadroPago(ped: any, entrega: string): string {
  const p = (contenido: string, estilo = '') => `<p style="margin:0 0 14px;${estilo}">${contenido}</p>`;
  const total = `<strong style="font-weight:600">${pesos(ped.total)}</strong>`;
  const comprobante = `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(`¡Hola! Te mando el comprobante de la transferencia de ${pesos(ped.total)} por mi pedido #${ped.numero}.`)}`;
  const pasos = ped.medio_pago === 'Efectivo' ? p(`Pagás ${total} en efectivo al retirarlo.`)
    : p(`Transferí ${total} al alias:`) + p(ALIAS, 'font-size:20px;font-weight:400') + p(`TITULAR: ${TITULAR_ALIAS}`)
      + p('Después mandanos el comprobante y confirmamos tu pedido.') + p(botonEmail('Enviar comprobante', comprobante));
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 28px;border:${LINEA}"><tr><td style="padding:20px 16px 6px;text-align:center">${pasos}${entrega ? p(entrega) : ''}</td></tr></table>`;
}

/** Pie de los emails a la clienta. */
const contacto = (web: string) => `<p style="margin:28px 0 0;text-align:center;font-size:13px;color:#7d5446">¿Alguna duda? Escribinos:<br>
  WhatsApp <a href="https://wa.me/${WHATSAPP}" style="color:#93341d">2266-525892</a> · <a href="mailto:munaypiezas@gmail.com" style="color:#93341d">munaypiezas@gmail.com</a></p>
  <p style="margin:16px 0 0;text-align:center;font-size:13px;color:#7d5446">Tenés 10 días corridos desde que recibís el pedido para arrepentirte de la compra:
  <a href="${escapar(web)}/#/arrepentimiento" style="color:#93341d">botón de arrepentimiento</a>.</p>`;

/** Email con el detalle del pedido. Los estilos van en cada etiqueta: muchos correos ignoran las hojas de estilo. */
export function htmlEmail(ped: any, c: { titulo: string; texto: string; extra?: string; boton: string; link: string; web?: string }) {
  const fila = (a: string, b: string, fuerte = false) => `<tr>
    <td style="padding:12px 0;border-bottom:${LINEA};${fuerte ? 'font-weight:600' : ''}">${a}</td>
    <td style="padding:12px 0 12px 16px;border-bottom:${LINEA};text-align:right;vertical-align:top;white-space:nowrap;${fuerte ? 'font-weight:600' : ''}">${b}</td></tr>`;
  const seguimiento = String(ped.seguimiento ?? '');
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light">
<link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@600&family=Jost:wght@300;400;600&display=swap" rel="stylesheet"></head>
<body style="margin:0;padding:0;background:#ffffff;color:#63382c;font-family:${LETRA};font-size:16px;font-weight:300;line-height:1.5">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#ffffff;color:#63382c;font-family:${LETRA};font-size:16px;font-weight:300;line-height:1.5">
<tr><td style="padding:14px 16px 20px;background:#63382c;color:#e4ccbf;text-align:center;font-family:'Cormorant Garamond',Georgia,serif;font-size:34px;font-weight:600;line-height:1">munay.</td></tr>
<tr><td style="padding:36px 16px 40px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:0 auto"><tr><td>
  <p style="margin:0;text-align:center;font-size:13px;font-weight:400;letter-spacing:0.2em;text-transform:uppercase;color:#93341d">Pedido #${ped.numero}</p>
  <h1 style="margin:6px 0 8px;text-align:center;font-family:${LETRA};font-size:30px;font-weight:400;line-height:1.25">${escapar(c.titulo)}</h1>
  <p style="margin:0 0 28px;text-align:center">${escapar(c.texto)}</p>
  ${ped.estado === 'enviado' && seguimiento ? `<p style="margin:0 0 28px;text-align:center">${/^https:\/\//.test(seguimiento)
    ? botonEmail('Seguir el envío', seguimiento) : `Número de seguimiento: <strong style="font-weight:600">${escapar(seguimiento)}</strong>`}</p>` : ''}
  ${c.extra ?? ''}
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:${LINEA};font-size:15px">
    ${ped.items.map((i: any) => fila(`${i.cantidad > 1 ? `${i.cantidad} × ` : ''}${escapar(i.producto_nombre)}${i.variante_nombre && i.variante_nombre !== 'Único' ? ` (${escapar(i.variante_nombre)})` : ''}`, pesos(i.precio_unitario * i.cantidad))).join('')}
    ${fila(`Costo del envío<br><span style="font-size:13px;color:#7d5446">${escapar(detalleEntrega(ped))}</span>`, Number(ped.envio) ? pesos(ped.envio) : ped.entrega === 'coordinar' ? 'A coordinar' : 'Gratis')}
    ${fila('Total', pesos(ped.total), true)}
  </table>
  <p style="margin:28px 0 0;text-align:center">${botonEmail(c.boton, c.link)}</p>
  ${c.web ? contacto(c.web) : ''}
</td></tr></table></td></tr></table></body></html>`;
}

const emailsListos = (env: Entorno) => Boolean(env.RESEND_API_KEY && env.EMAIL_REMITENTE);

async function mandarEmail(para: string, asunto: string, html: string, responderA: string | undefined, env: Entorno) {
  const respuesta = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    signal: AbortSignal.timeout(8_000),
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: env.EMAIL_REMITENTE, to: [para], subject: asunto, html, ...(responderA ? { reply_to: responderA } : {}) }),
  });
  if (!respuesta.ok) throw new Error(`Resend ${respuesta.status}: ${(await respuesta.text()).slice(0, 300)}`);
}

/** Anota el aviso antes de mandarlo, para que dos llamadas a la vez no lo repitan. false = ya había salido. */
async function unaSolaVez(ped: any, tipo: string, env: Entorno, mandar: () => Promise<void>): Promise<boolean> {
  const anotados = await base('pedido_avisos?on_conflict=pedido_id,tipo', env, {
    method: 'POST', body: JSON.stringify({ pedido_id: ped.id, tipo }),
    headers: { Prefer: 'resolution=ignore-duplicates,return=representation' },
  });
  if (!anotados?.length) return false;
  try {
    await mandar();
    return true;
  } catch (error) {
    await base(`pedido_avisos?pedido_id=eq.${ped.id}&tipo=eq.${tipo}`, env, { method: 'DELETE' }); // para poder reintentar
    throw error;
  }
}

function mandarAClienta(ped: any, env: Entorno) {
  const t = textoAviso(ped);
  if (!t) throw new ErrorVisible('Ese estado no tiene un email para mandar.');
  return mandarEmail(ped.email, t.asunto, htmlEmail(ped, {
    ...t, boton: 'Ver mi pedido', link: `${direccionWeb(env)}/?pedido=${ped.codigo}`, web: direccionWeb(env),
  }), env.EMAIL_AVISOS, env);
}

/** Pedido recién cobrado (o a cobrar): confirmación a la clienta y aviso a Munay. Si un email falla, el pedido sigue igual. */
async function avisarCompra(ped: any, env: Entorno, tipoRevisar = 'munay-revisar') {
  if (!emailsListos(env) || !['pagado', 'a_cobrar', 'revisar', 'devuelto'].includes(ped?.estado)) return;
  const intentar = async (tipo: string, mandar: () => Promise<void>) => {
    try {
      await unaSolaVez(ped, tipo, env, mandar);
    } catch (error) {
      console.error(`email ${tipo}:`, error);
    }
  };
  const [tipo, asunto, titulo] = ped.estado === 'revisar' ? [tipoRevisar, `⚠ Revisar el pedido #${ped.numero}`, 'Hay un pedido para revisar']
    : ped.estado === 'devuelto' ? ['munay-devuelto', `Devolución · Pedido #${ped.numero}`, 'Se devolvió un pago']
      : ped.estado === 'a_cobrar' ? ['munay-a-cobrar', `Pedido a cobrar #${ped.numero} · ${pesos(ped.total)} · ${ped.medio_pago}`, 'Nuevo pedido a cobrar']
        : ['munay', `Nueva venta · Pedido #${ped.numero} · ${pesos(ped.total)}`, 'Nueva venta online'];
  await Promise.all([
    ['pagado', 'a_cobrar'].includes(ped.estado) ? intentar(ped.estado, () => mandarAClienta(ped, env)) : null,
    env.EMAIL_AVISOS ? intentar(tipo, () => mandarEmail(
      env.EMAIL_AVISOS!,
      asunto,
      htmlEmail(ped, {
        titulo,
        texto: ped.estado === 'pagado' ? 'El pago ya está acreditado en Mercado Pago.'
          : ped.estado === 'a_cobrar' ? `Eligió pagar con ${ped.medio_pago.toLowerCase()}. Las piezas ya están apartadas. Cuando recibas la plata, tocá «Cobrar» en el pedido.`
            : ped.motivo,
        extra: `<p style="margin:0 0 20px;font-size:14px">${[['Cliente', ped.nombre], ['Email', ped.email], ['Teléfono', ped.telefono], ['DNI', ped.documento], ['Aclaraciones', ped.nota]]
          .filter(([, v]) => v).map(([k, v]) => `<strong>${k}:</strong> ${escapar(v)}`).join('<br>')}</p>`,
        boton: 'Abrir en el panel', link: `${direccionWeb(env)}/admin.html#/pedidos`,
      }), ped.email, env)) : null,
  ]);
}

/**
 * Botón de arrepentimiento (Disposición 954/2025): sin registro, y con un código
 * de gestión. Queda anotado aunque los emails no salgan; repetirlo da el mismo código.
 */
async function arrepentimiento(cuerpo: any, env: Entorno) {
  const email = texto(cuerpo.email, 128).toLowerCase();
  const [encontrado] = Number.isSafeInteger(cuerpo.numero) && email
    ? (await base(`pedidos?numero=eq.${cuerpo.numero}&email=eq.${encodeURIComponent(email)}&or=(pagado_en.not.is.null,estado.eq.a_cobrar)&select=codigo`, env)) ?? [] : [];
  if (!encontrado) throw new ErrorVisible('No encontramos una compra con ese número y ese email. Revisalos o escribinos por WhatsApp.', 404);
  const ped = await rpc('pedido_completo', { p_codigo: encontrado.codigo }, env);
  const gestion = `ARR-${ped.numero}-${ped.codigo.slice(0, 6).toUpperCase()}`;
  await base('pedido_avisos?on_conflict=pedido_id,tipo', env, {
    method: 'POST', body: JSON.stringify({ pedido_id: ped.id, tipo: 'arrepentimiento' }), headers: { Prefer: 'resolution=ignore-duplicates' },
  });

  if (emailsListos(env)) {
    const web = direccionWeb(env);
    const resultados = await Promise.allSettled([
      unaSolaVez(ped, 'arrepentimiento-email', env, () => mandarEmail(ped.email, `Recibimos tu cancelación · Pedido #${ped.numero}`, htmlEmail(ped, {
        titulo: 'Recibimos tu pedido de cancelación',
        texto: `Tu código de gestión es ${gestion}. Te escribimos para coordinar la devolución.`,
        boton: 'Ver mi pedido', link: `${web}/?pedido=${ped.codigo}`, web,
      }), env.EMAIL_AVISOS, env)),
      env.EMAIL_AVISOS ? unaSolaVez(ped, 'arrepentimiento-munay', env, () => mandarEmail(env.EMAIL_AVISOS!, `⚠ Arrepentimiento · Pedido #${ped.numero}`, htmlEmail(ped, {
        titulo: 'Pidieron cancelar una compra',
        texto: `${ped.nombre} usó el botón de arrepentimiento. Código de gestión: ${gestion}. Escribile a ${ped.email} o al ${ped.telefono}.`,
        boton: 'Abrir en el panel', link: `${web}/admin.html#/pedidos`,
      }), ped.email, env)) : null,
    ]);
    for (const r of resultados) if (r.status === 'rejected') console.error('email arrepentimiento:', r.reason);
  }
  return { gestion };
}

/** Quién es lo decide la base, con la sesión del panel. */
async function exigirAdmin(pedido: Request, env: Entorno) {
  const sesion = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/es_admin`, {
    method: 'POST', body: '{}',
    headers: { apikey: pedido.headers.get('apikey') ?? '', Authorization: pedido.headers.get('authorization') ?? '', 'Content-Type': 'application/json' },
  });
  if (!sesion.ok || (await sesion.json()) !== true) throw new ErrorVisible('Tu cuenta no tiene permiso para esto.', 403);
}

/** Desde el panel: manda a la clienta el email del estado actual. Con `repetir`, aunque ya haya salido. */
async function avisar(cuerpo: any, pedido: Request, env: Entorno) {
  if (!CODIGO.test(cuerpo.codigo ?? '')) throw new ErrorVisible('No encontramos ese pedido.', 404);
  await exigirAdmin(pedido, env);
  if (!emailsListos(env)) throw new ErrorVisible('Los emails todavía no están configurados (falta la cuenta de Resend).', 409);

  const ped = await rpc('pedido_completo', { p_codigo: cuerpo.codigo }, env);
  if (!ped) throw new ErrorVisible('No encontramos ese pedido.', 404);
  try {
    if (cuerpo.repetir === true) {
      await mandarAClienta(ped, env);
      return { enviado: true };
    }
    return { enviado: await unaSolaVez(ped, ped.estado, env, () => mandarAClienta(ped, env)) };
  } catch (error) {
    if (error instanceof ErrorVisible) throw error;
    console.error('email:', error);
    throw new ErrorVisible('No se pudo mandar el email. Probá de nuevo en un momento.', 502);
  }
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
    await avisarCompra(await rpc('pedido_completo', { p_codigo: ped.codigo }, env), env);
  } else if (status === 'refunded') {
    // Se devolvió todo: se anula la venta, y las piezas vuelven al stock si no se habían despachado
    const guia = ped.envio_opcion?.guia?.estado;
    await rpc('devolver_pedido', { p_pedido: ped.id, p_despachado: EN_CAMINO.includes(guia) || ENTREGADOS.includes(guia) }, env);
    await avisarCompra(await rpc('pedido_completo', { p_codigo: ped.codigo }, env), env);
  } else if (status === 'charged_back' || detalle === 'partially_refunded') {
    await base(`pedidos?id=eq.${ped.id}&estado=neq.devuelto`, env, {
      method: 'PATCH',
      body: JSON.stringify({
        estado: 'revisar',
        motivo: 'Mercado Pago informa una devolución parcial o un reclamo. Revisá la venta y el stock.',
      }),
    });
    // Con su propio tipo: el pedido puede haber tenido antes otro aviso para revisar
    await avisarCompra(await rpc('pedido_completo', { p_codigo: ped.codigo }, env), env, 'munay-devolucion');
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
    headers: { apikey: clave, Authorization: `Bearer ${clave}`, 'Content-Type': 'application/json', ...(opciones.headers as Record<string, string>) },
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
