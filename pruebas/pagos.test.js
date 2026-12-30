/**
 * Función `pagos` (supabase/functions/pagos): se simulan Mercado Pago y la
 * base, y se comprueba que un pedido solo se confirme cuando corresponde.
 * @vitest-environment node
 */

import { createHmac } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { armarEnvio, armarOrden, atender, codigoPostalCorto, htmlEmail, leerCuotas, leerOpciones, opcionesAndreani, paqueteDe, textoAviso, validarCompra } from '../supabase/functions/pagos/index.ts';

const WEB = 'https://munaypiezas.com.ar';
const ENV = {
  SUPABASE_URL: 'https://base.test', SUPABASE_SERVICE_ROLE_KEY: 'servicio',
  MP_ACCESS_TOKEN: 'token', MP_FIRMA_SECRETA: 'secreto', ORIGENES: `${WEB}, http://localhost:5173`,
};
const CODIGO = 'a'.repeat(64);
const VARIANTE = '11111111-2222-3333-4444-555555555555';
const DATOS = { nombre: 'Ana Prueba', email: 'ana@example.com', telefono: '249 400-0000', entrega: 'tandil', calle: 'Calle', numero: '123' };
const pedidoBase = () => ({
  id: 'p1', numero: 1001, codigo: CODIGO, estado: 'pendiente', email: DATOS.email, telefono: DATOS.telefono, direccion: 'Calle 123',
  entrega: 'tandil', envio: 0, total: 2500, mp_orden: 'ORD1', pagado_en: null,
  items: [{ producto_nombre: 'Collar', variante_nombre: 'Rosa', cantidad: 2, precio_unitario: 1250 }],
});

const DESTINO = { codigoPostal: 'C1425ABC', localidad: 'Ciudad de Buenos Aires', provincia: 'Capital Federal' };
const CON_ENVIO = { ...DATOS, ...DESTINO, entrega: 'envio', documento: '30.123.456' };
const resultado = (code, precio, extra = {}) => ({
  selectable: true, carrier: { id: 7, name: 'Correo X' }, service_type: { code, name: 'Entrega a domicilio' },
  delivery_time: { estimated_delivery: '2027-01-08T00:00:00Z' }, amounts: { price_incl_tax: precio }, ...extra,
});

let pedido;
let orden;
let llamadas;
let zipnova;
let andreani;
let avisos; // tipos de email ya anotados
let esAdmin;
let resend;
let conGuia; // ¿la base encuentra un pedido con ese envío?

beforeEach(() => {
  pedido = pedidoBase();
  orden = { id: 'ORD1', status: 'created', external_reference: CODIGO, checkout_url: 'https://mp.test/pagar', total_paid_amount: '2500.00' };
  llamadas = [];
  andreani = null;
  avisos = [];
  esAdmin = true;
  resend = 200;
  conGuia = true;
  zipnova = { all_results: [resultado('standard_delivery', 7999.5)] };
  vi.stubGlobal('fetch', vi.fn(async (url, opciones = {}) => {
    const cuerpo = opciones.body ? JSON.parse(opciones.body) : undefined;
    llamadas.push({ url: String(url), metodo: opciones.method ?? 'GET', cuerpo });
    const dar = (datos, status = 200) => new Response(JSON.stringify(datos), { status });
    if (url.startsWith('https://api.mercadopago.com')) return orden.error ? dar({}, 500) : dar(orden);
    if (url.includes('/label.pdf')) return dar({ format: 'pdf', body: 'JVBERi0x' });
    if (url.includes('/document.pdf')) return dar({}, 404);
    if (url.includes('zipnova')) return zipnova?.error ? dar({ message: 'x' }, zipnova.error) : zipnova ? dar(zipnova) : dar({}, 500);
    if (url.includes('andreani')) return dar(andreani);
    if (url.includes('resend')) return dar({}, resend);
    if (url.includes('/rpc/es_admin')) return dar(esAdmin);
    if (url.includes('/pedido_avisos')) {
      if (opciones.method === 'DELETE') avisos = [];
      else if (avisos.includes(cuerpo.tipo)) return dar([]);
      else avisos.push(cuerpo.tipo);
      return dar([cuerpo ?? {}]);
    }
    if (url.includes('/variantes?')) return dar([{ id: VARIANTE, precio: '1250.00' }]);
    if (url.includes('/rpc/devolver_pedido')) return dar(Object.assign(pedido, { estado: 'devuelto', motivo: 'Se devolvió el pago.' }) && null);
    if (url.includes('/rpc/crear_pedido') || url.includes('/rpc/pedido_completo')) return dar(pedido);
    if (url.includes('/rest/v1/pedidos?mp_orden=')) {
      const columnas = new URL(url).searchParams.get('select').split(',');
      return dar(url.includes('ORD1&') ? [Object.fromEntries(columnas.map((c) => [c, pedido[c]]))] : []);
    }
    if (url.includes('/pedidos?numero=')) return dar(url.includes(`=eq.${pedido.numero}&email=eq.${encodeURIComponent(pedido.email)}&`) && pedido.pagado_en ? [{ codigo: CODIGO }] : []);
    if (url.includes('envio_opcion->guia')) return dar(conGuia ? [{ codigo: CODIGO }] : []);
    if (opciones.method === 'PATCH' && url.includes('&estado=in.(')) {
      if (!url.match(/in\.\((.*)\)/)[1].split(',').includes(pedido.estado)) return dar([]);
      Object.assign(pedido, cuerpo);
      return dar([pedido]);
    }
    if (opciones.method === 'PATCH') Object.assign(pedido, cuerpo);
    return dar(null);
  }));
});
afterEach(() => vi.unstubAllGlobals());

const llamo = (parte) => llamadas.filter((l) => l.url.includes(parte));
const enviar = (accion, cuerpo, origin = WEB, env = ENV) =>
  atender(new Request(`https://base.test/functions/v1/pagos/${accion}`, {
    method: 'POST', headers: { origin }, body: JSON.stringify(cuerpo),
  }), env);
const avisar = (id = 'ORD1', secreto = 'secreto', env = ENV) => {
  const v1 = createHmac('sha256', secreto).update(`id:${id.toLowerCase()};request-id:r1;ts:123;`).digest('hex');
  return atender(new Request(`https://base.test/functions/v1/pagos/aviso?data.id=${id}&type=order`, {
    method: 'POST', headers: { 'x-signature': `ts=123,v1=${v1}`, 'x-request-id': 'r1' }, body: JSON.stringify({ data: { id } }),
  }), env);
};

describe('crear', () => {
  it('no manda a la base los precios que lleguen del navegador', async () => {
    const r = await enviar('crear', { items: [{ variante: VARIANTE, cantidad: 2, precio: 1 }], datos: DATOS });
    expect(await r.json()).toEqual({ codigo: CODIGO, numero: 1001, url: 'https://mp.test/pagar' });
    expect(llamo('crear_pedido')[0].cuerpo.p_items).toEqual([{ variante: VARIANTE, cantidad: 2 }]);
  });

  it('devuelve las piezas si Mercado Pago falla', async () => {
    orden.error = true;
    expect((await enviar('crear', { items: [{ variante: VARIANTE, cantidad: 1 }], datos: DATOS })).status).toBe(502);
    expect(llamo('liberar_pedido')).toHaveLength(1);
  });

  it('rechaza otros sitios y datos incompletos', async () => {
    expect((await enviar('crear', {}, 'https://otro.com')).status).toBe(403);
    expect(() => validarCompra({ items: [{ variante: VARIANTE, cantidad: -1 }], datos: DATOS })).toThrow();
    expect(() => validarCompra({ items: [{ variante: VARIANTE, cantidad: 1 }], datos: { ...DATOS, email: 'ana@' } })).toThrow(/email/);
    expect(() => validarCompra({ items: [{ variante: VARIANTE, cantidad: 1 }], datos: { ...DATOS, entrega: 'envio' } })).toThrow(/código postal/);
    const con = (datos, envio) => () => validarCompra({ items: [{ variante: VARIANTE, cantidad: 1 }], datos: { ...CON_ENVIO, ...datos }, envio });
    expect(con({ nombre: 'Ana' })).toThrow(/apellido/);
    expect(con({ telefono: '15 4000000' })).toThrow(/código de área/);
    expect(con({ codigoPostal: '9999' })).toThrow(/no existe/);
    expect(con({ codigoPostal: '7400' })).toThrow(/no corresponde/);
    expect(con({ provincia: 'Buenos Aire' })).toThrow(/provincia/);
    expect(con({ numero: '' })).toThrow(/número/);
    expect(con({ numero: '', calle: '' }, { id: 'pickup_point:233:1' })().datos.direccion).toBe(''); // retira en sucursal
    expect(con({ piso: '2 B' })().datos.direccion).toBe('Calle 123, 2 B');
  });

  it('no deja pagar de nuevo si el pago anterior ya se acreditó', async () => {
    Object.assign(orden, { status: 'processed', status_detail: 'accredited' });
    const r = await enviar('crear', { items: [{ variante: VARIANTE, cantidad: 1 }], datos: DATOS, anterior: CODIGO });
    expect(r.status).toBe(409);
    expect(llamo('confirmar_pedido')).toHaveLength(1);
    expect(llamo('crear_pedido')).toHaveLength(0);
  });

  it('el total de la orden es la suma de los ítems, con el envío', () => {
    const o = armarOrden({ ...pedidoBase(), envio: 300, total: 2800 }, WEB);
    expect(o.items.reduce((s, i) => s + Number(i.unit_price) * i.quantity, 0).toFixed(2)).toBe(o.total_amount);
  });
});

describe('transferencia y efectivo', () => {
  const CON_EMAIL = { ...ENV, RESEND_API_KEY: 'r', EMAIL_REMITENTE: 'Munay <a@b.test>', EMAIL_AVISOS: 'munay@example.com' };
  const comprar = (medio, datos = {}, env = CON_EMAIL) =>
    enviar('crear', { items: [{ variante: VARIANTE, cantidad: 1 }], medio, datos: { ...DATOS, entrega: 'retiro', ...datos } }, WEB, env);

  it('crea el pedido a cobrar sin pasar por Mercado Pago y avisa a las dos partes', async () => {
    Object.assign(pedido, { estado: 'a_cobrar', medio_pago: 'Transferencia', entrega: 'retiro', mp_orden: null });
    const r = await comprar('transferencia');
    expect(await r.json()).toEqual({ codigo: CODIGO, numero: 1001 });
    expect(llamo('crear_pedido_a_cobrar')[0].cuerpo).toMatchObject({ p_medio: 'Transferencia', p_datos: { entrega: 'retiro' } });
    expect(llamo('mercadopago')).toHaveLength(0);
    const [clienta, munay] = llamo('resend').map((l) => l.cuerpo);
    expect(clienta.html).toMatch(/MUNAY\.PIEZAS.*TITULAR: FIORELLA LA BARBERA.*wa\.me\/5492266525892\?text=/);
    expect(munay.subject).toMatch(/a cobrar #1001 .*Transferencia/);
  });

  it('el efectivo es solo para retirar en Tandil', async () => {
    expect((await comprar('efectivo', { entrega: 'tandil' })).status).toBe(400);
    expect((await comprar('efectivo', CON_ENVIO)).status).toBe(400);
    expect((await comprar('cheque')).status).toBe(400);
    expect(llamo('crear_pedido')).toHaveLength(0);
    expect((await comprar('efectivo')).status).toBe(200);
  });

  it('lo cobrado desde el panel no manda solo el email de Mercado Pago', async () => {
    Object.assign(pedido, { estado: 'pagado', medio_pago: 'Efectivo', mp_orden: null, pagado_en: new Date().toISOString() });
    const datos = await (await enviar('estado', { codigo: CODIGO }, WEB, CON_EMAIL)).json();
    expect(datos.medioPago).toBe('Efectivo');
    expect(llamo('resend')).toHaveLength(0);
  });
});

describe('cuotas', () => {
  const COSTOS = [{ payer_costs: [
    { installments: 3, installment_amount: 6200, total_amount: 18600, labels: ['CFT_120,50%|TEA_90,10%'] },
    { installments: 1, installment_amount: 16000, total_amount: 16000, labels: ['CFT_0,00%|TEA_0,00%'] },
    { installments: 12, installment_amount: 2500, total_amount: 30000, labels: [] },
  ] }];

  it('ordena las cuotas, lee el CFT y respeta el máximo', () => {
    expect(leerCuotas(COSTOS, 6)).toEqual([
      { cuotas: 1, valor: 16000, total: 16000, cft: '0,00%', tea: '0,00%' },
      { cuotas: 3, valor: 6200, total: 18600, cft: '120,50%', tea: '90,10%' },
    ]);
    expect(leerCuotas({ message: 'error' })).toEqual([]);
  });

  it('pregunta una vez por importe, y si falla no muestra nada', async () => {
    orden.error = true;
    expect(await (await enviar('cuotas', { monto: 16000 })).json()).toEqual({ cuotas: [] });
    orden = COSTOS;
    expect((await (await enviar('cuotas', { monto: 16000 })).json()).cuotas).toHaveLength(3);
    await enviar('cuotas', { monto: 16000 });
    expect(llamo('installments')).toHaveLength(2);
    expect((await enviar('cuotas', { monto: 'x' })).status).toBe(400);
  });
});

describe('envíos', () => {
  const ENV_Z = { ...ENV, ZIPNOVA_TOKEN: 't', ZIPNOVA_SECRET: 's', ZIPNOVA_CUENTA: '55' };
  const pedir = (accion, cuerpo, env = ENV_Z) => atender(new Request(`https://base.test/pagos/${accion}`, {
    method: 'POST', headers: { origin: WEB }, body: JSON.stringify({ items: [{ variante: VARIANTE, cantidad: 2 }], ...cuerpo }),
  }), env);
  const cotizar = async (destino, env) => (await (await pedir('cotizar', { destino }, env)).json()).opciones;

  it('en Tandil es gratis, sin consultar a nadie', async () => {
    expect(await cotizar({ codigoPostal: 'B7000XYZ', localidad: 'Tandil', provincia: 'Buenos Aires' })).toMatchObject([{ precio: 0 }]);
    expect(llamadas).toHaveLength(0);
    expect(validarCompra({ items: [{ variante: VARIANTE, cantidad: 1 }], datos: { ...CON_ENVIO, codigoPostal: '7000', provincia: 'Buenos Aires' } }).datos.entrega).toBe('tandil');
  });

  it('cotiza asegurando el valor real de las piezas', async () => {
    expect(await cotizar(DESTINO)).toMatchObject([{ id: 'standard_delivery:7', precio: 8000 }]);
    expect(llamo('zipnova')[0].cuerpo).toMatchObject({ account_id: 55, declared_value: 2500, destination: { zipcode: '1425' }, packages: [{ height: 5, weight: 500 }] });
  });

  it('el paquete depende de la cantidad de piezas', () => {
    expect([1, 2, 3, 4, 5, 6, 10].map((n) => paqueteDe(n).weight)).toEqual([500, 500, 700, 800, 1000, 1500, 1500]);
    expect([paqueteDe(5), paqueteDe(6)].map((p) => [p.length, p.width, p.height])).toEqual([[20, 10, 5], [20, 10, 10]]);
  });

  it('si no responde o no está configurado, no ofrece opciones', async () => {
    expect(await cotizar(DESTINO, ENV)).toEqual([]);
    zipnova = null;
    expect(await cotizar(DESTINO)).toEqual([]);
  });

  it('cobra lo que cotiza el servidor y rechaza un costo cambiado', async () => {
    const mal = await pedir('crear', { datos: CON_ENVIO, envio: { id: 'standard_delivery:7', precio: 1 } });
    expect(mal.status).toBe(409);
    expect((await pedir('crear', { datos: CON_ENVIO })).status).toBe(409);
    expect(llamo('crear_pedido')).toHaveLength(0);
    await pedir('crear', { datos: CON_ENVIO, envio: { id: 'standard_delivery:7', precio: 8000 } });
    expect(llamo('crear_pedido')[0].cuerpo.p_datos).toMatchObject({ entrega: 'envio', envio: 8000, documento: '30123456' });
  });

  it('sin cotización, el pedido queda a coordinar y no cobra envío', async () => {
    await pedir('crear', { datos: CON_ENVIO }, ENV);
    expect(llamo('crear_pedido')[0].cuerpo.p_datos).toMatchObject({ entrega: 'coordinar', envio: 0 });
  });

  const sucursal = (id, provincia, lat, extra = {}) => ({
    id, descripcion: `SUC ${id}`, direccion: { calle: 'Mitre ', numero: String(id), localidad: 'Centro', provincia },
    coordenadas: { latitud: lat, longitud: '-60' }, datosAdicionales: { entregaEnvios: true }, codigosPostalesAtendidos: [], ...extra,
  });

  it('Andreani: precio por provincia y sucursales cercanas', () => {
    const lista = [
      sucursal(3, 'Buenos Aires', '-34.05'),
      sucursal(1, 'Buenos Aires', '-34', { codigosPostalesAtendidos: ['1425'] }),
      { ...sucursal(3, 'Buenos Aires', '-34.06'), id: 8 }, // misma dirección que la 3
      sucursal(4, 'Buenos Aires', '-36'), // lejos
      sucursal(5, 'Buenos Aires', ''), // sin ubicación
      sucursal(6, 'Buenos Aires', '-34', { datosAdicionales: { entregaEnvios: false } }),
      sucursal(7, 'Salta', '-24', { codigosPostalesAtendidos: ['4400'] }),
    ];
    const o = opcionesAndreani(lista, '1425');
    expect(o.map((x) => [x.id, x.precio])).toEqual([
      ['andreani:sucursal:1', 11387], ['andreani:sucursal:3', 11387], ['andreani:domicilio', 14703],
    ]);
    expect(o[0].detalle).toBe('Andreani · Mitre 1 · Centro');
    expect(opcionesAndreani(lista, '4400').at(-1).precio).toBe(16805);
    expect(opcionesAndreani(lista, '9999')).toEqual([]);
  });

  it('junta los dos correos, y si uno falla queda el otro', async () => {
    andreani = [sucursal(1, 'Buenos Aires', '-34', { codigosPostalesAtendidos: ['1425'] })];
    expect((await cotizar(DESTINO)).map((x) => x.id)).toEqual(['standard_delivery:7']); // apagado por defecto
    const con = { ...ENV_Z, ANDREANI: 'si' };
    expect((await cotizar(DESTINO, con)).map((x) => x.id)).toEqual(['standard_delivery:7', 'andreani:sucursal:1', 'andreani:domicilio']);
    zipnova = null;
    expect((await cotizar(DESTINO, con)).map((x) => x.id)).toEqual(['andreani:sucursal:1', 'andreani:domicilio']);
    await pedir('crear', { datos: CON_ENVIO, envio: { id: 'andreani:domicilio', precio: 14703 } }, con);
    expect(llamo('crear_pedido')[0].cuerpo.p_datos).toMatchObject({ envio: 14703, envioOpcion: { detalle: 'Andreani' } });
  });

  it('muestra todos los correos, sin repetir el mismo servicio', () => {
    const o = leerOpciones({ all_results: [
      resultado('standard_delivery', 9000),
      resultado('standard_delivery', 8000),
      resultado('standard_delivery', 8500, { carrier: { id: 9, name: 'Correo Y' } }),
    ] });
    expect(o.map((x) => [x.detalle, x.precio])).toEqual([['Correo X', 8000], ['Correo Y', 8500]]);
  });

  it('separa las sucursales y descarta lo que no se puede elegir', () => {
    const punto = (n) => ({ point_id: n, description: `Correo X - Suc ${n}`, location: { city: 'Azul' } });
    const o = leerOpciones({ all_results: [
      resultado('pickup_point', 5000, { pickup_points: [punto(1), punto(2)] }),
      resultado('standard_delivery', 100, { selectable: false }),
    ] });
    expect(o.map((x) => x.id)).toEqual(['pickup_point:7:1', 'pickup_point:7:2']);
    expect(o[0].detalle).toBe('Correo X · Suc 1 · Azul');
    expect(codigoPostalCorto('70')).toBe('');
  });
});

describe('aviso de Mercado Pago', () => {
  it('confirma solo si la orden está acreditada', async () => {
    expect((await avisar()).status).toBe(200);
    expect(llamo('confirmar_pedido')).toHaveLength(0);
    Object.assign(orden, { status: 'processed', status_detail: 'accredited' });
    await avisar();
    expect(llamo('confirmar_pedido')[0].cuerpo).toEqual({ p_codigo: CODIGO, p_orden: 'ORD1', p_monto: 2500 });
  });

  it('el interés de las cuotas no cambia el monto del pedido, pero un pago menor sí', async () => {
    orden = { ...orden, status: 'processed', status_detail: 'accredited', total_amount: '2500.00', total_paid_amount: '2620.40' };
    await avisar();
    orden.total_paid_amount = '2000.00';
    await avisar();
    expect(llamo('confirmar_pedido').map((l) => l.cuerpo.p_monto)).toEqual([2500, 2000]);
  });

  it('rechaza una firma falsa sin consultar nada', async () => {
    expect((await avisar('ORD1', 'otra')).status).toBe(401);
    expect(llamadas).toHaveLength(0);
  });

  it('ignora órdenes ajenas y pide reintento si algo falla', async () => {
    expect((await avisar('ORD9')).status).toBe(200);
    orden.error = true;
    expect((await avisar()).status).toBe(500);
  });

  it('suelta las piezas si el pago se rechazó', async () => {
    orden.status = 'failed';
    await avisar();
    expect(llamo('liberar_pedido')[0].cuerpo.p_estado).toBe('cancelado');
  });
});

describe('estado', () => {
  it('no muestra los datos personales', async () => {
    const texto = await (await enviar('estado', { codigo: CODIGO })).text();
    expect(texto).toContain('Collar');
    for (const dato of [DATOS.email, DATOS.telefono, DATOS.direccion]) expect(texto).not.toContain(dato);
  });

  it('dice cómo viene el pago mientras la orden sigue abierta', async () => {
    const ver = async () => {
      const { estado, pago, pagar } = await (await enviar('estado', { codigo: CODIGO })).json();
      return [estado, pago, pagar];
    };
    pedido.mp_orden = 'ORD1';
    expect(await ver()).toEqual(['pendiente', 'sin_pagar', 'https://mp.test/pagar']);
    orden.transactions = { payments: [{ status: 'failed', status_detail: 'rejected_by_issuer' }] };
    expect(await ver()).toEqual(['pendiente', 'rechazado', 'https://mp.test/pagar']);
    orden.status = 'processing';
    expect(await ver()).toEqual(['pendiente', 'en_revision', '']);
  });
});

describe('emails', () => {
  const CON_EMAIL = { ...ENV, RESEND_API_KEY: 'r', EMAIL_REMITENTE: 'Munay <a@munay.test>', EMAIL_AVISOS: 'munay@munay.test' };
  const mandados = () => llamo('resend').map((l) => [l.cuerpo.to[0], l.cuerpo.subject]);
  const cobrar = () => {
    Object.assign(orden, { status: 'processed', status_detail: 'accredited' });
    Object.assign(pedido, { estado: 'pagado', pagado_en: new Date().toISOString() });
  };

  it('al cobrar avisa una sola vez a cada parte, aunque el aviso se repita', async () => {
    cobrar();
    await avisar('ORD1', 'secreto', CON_EMAIL);
    await avisar('ORD1', 'secreto', CON_EMAIL);
    await enviar('estado', { codigo: CODIGO }, WEB, CON_EMAIL);
    expect(mandados().sort()).toEqual([[DATOS.email, 'Recibimos tu compra · Pedido #1001'], ['munay@munay.test', 'Nueva venta · Pedido #1001 · $2.500']]);
    expect(llamo('resend')[0].cuerpo.html).toContain(`${WEB}/?pedido=${CODIGO}`);
    const [clienta, munay] = [DATOS.email, 'munay@munay.test'].map((para) => llamo('resend').find((l) => l.cuerpo.to[0] === para).cuerpo.html);
    expect(clienta).toContain('https://wa.me/5492266525892');
    expect(clienta).toContain(`${WEB}/#/arrepentimiento`);
    expect(munay).not.toContain('wa.me');
  });

  it('una devolución total cierra el pedido y avisa solo a Munay, una vez', async () => {
    cobrar();
    avisos.push('pagado', 'munay');
    pedido.envio_opcion = { nombre: 'Envío', detalle: 'Correo X', guia: { estado: 'in_transit' } };
    orden.status = orden.status_detail = 'refunded';
    await avisar('ORD1', 'secreto', CON_EMAIL);
    await avisar('ORD1', 'secreto', CON_EMAIL);
    expect(llamo('devolver_pedido')[0].cuerpo).toMatchObject({ p_despachado: true });
    expect(mandados()).toEqual([['munay@munay.test', 'Devolución · Pedido #1001']]);
  });

  it('una devolución parcial queda para revisar, aunque ya hubiera otro aviso', async () => {
    cobrar();
    avisos.push('pagado', 'munay', 'munay-revisar');
    orden.status_detail = 'partially_refunded';
    await avisar('ORD1', 'secreto', CON_EMAIL);
    await avisar('ORD1', 'secreto', CON_EMAIL);
    expect(pedido.estado).toBe('revisar');
    expect(mandados()).toEqual([['munay@munay.test', '⚠ Revisar el pedido #1001']]);
  });

  it('sin configurar no manda nada, y si falla el pedido sigue y se puede reintentar', async () => {
    cobrar();
    expect((await avisar()).status).toBe(200);
    expect(llamo('pedido_avisos')).toHaveLength(0);
    resend = 500;
    expect((await avisar('ORD1', 'secreto', CON_EMAIL)).status).toBe(200);
    expect(avisos).toEqual([]);
  });

  it('arrepentimiento: da un código, avisa una vez y no revela compras ajenas', async () => {
    const pedir = (numero, email) => enviar('arrepentimiento', { numero, email }, WEB, CON_EMAIL);
    expect((await pedir(1001, DATOS.email)).status).toBe(404); // sin pagar
    cobrar();
    expect((await pedir(1001, 'otra@example.com')).status).toBe(404);
    expect((await pedir('1001&x=1', DATOS.email)).status).toBe(404);
    expect(mandados()).toEqual([]);
    expect(await (await pedir(1001, ' Ana@Example.com ')).json()).toEqual({ gestion: 'ARR-1001-AAAAAA' });
    expect(await (await pedir(1001, DATOS.email)).json()).toEqual({ gestion: 'ARR-1001-AAAAAA' });
    expect(mandados().map(([para]) => para).sort()).toEqual([DATOS.email, 'munay@munay.test']);
    expect(avisos).toContain('arrepentimiento');
  });

  it('el arrepentimiento queda anotado aunque el email falle', async () => {
    cobrar();
    resend = 500;
    expect((await enviar('arrepentimiento', { numero: 1001, email: DATOS.email }, WEB, CON_EMAIL)).status).toBe(200);
    expect(llamo('pedido_avisos').some((l) => l.metodo === 'POST' && l.cuerpo.tipo === 'arrepentimiento')).toBe(true);
  });

  it('desde el panel, solo una administradora', async () => {
    pedido.estado = 'enviado';
    esAdmin = false;
    expect((await enviar('avisar', { codigo: CODIGO }, WEB, CON_EMAIL)).status).toBe(403);
    expect(mandados()).toEqual([]);
    esAdmin = true;
    expect(await (await enviar('avisar', { codigo: CODIGO }, WEB, CON_EMAIL)).json()).toEqual({ enviado: true });
    expect(await (await enviar('avisar', { codigo: CODIGO }, WEB, CON_EMAIL)).json()).toEqual({ enviado: false });
    expect(await (await enviar('avisar', { codigo: CODIGO, repetir: true }, WEB, CON_EMAIL)).json()).toEqual({ enviado: true });
  });

  it('muestra la sucursal y no deja pasar código en los textos', () => {
    const ped = {
      ...pedidoBase(), estado: 'enviado', entrega: 'envio', envio: 100, seguimiento: '<b>AR1</b>', direccion: '',
      envio_opcion: { id: 'pickup_point:233:1504', nombre: 'Retiro en sucursal', detalle: 'Correo Argentino · Olavarria · Gral Paz 2973' },
    };
    const html = htmlEmail(ped, { ...textoAviso(ped), boton: 'Ver', link: WEB });
    expect(html).toContain('Retiro en sucursal Correo Argentino: Olavarria - Gral Paz 2973');
    const domicilio = { ...ped, direccion: 'Mitre 12, 2 B', localidad: 'Azul', envio_opcion: { id: 'standard_delivery:233', nombre: 'Entrega', detalle: 'Correo Argentino' } };
    expect(htmlEmail(domicilio, { titulo: '', texto: '', boton: '', link: WEB })).toContain('Envío a domicilio: Mitre 12, 2 B - Azul');
    expect(html).not.toContain('<b>AR1');
    expect(textoAviso(ped).texto).toMatch(/DNI/);
    expect(textoAviso({ ...ped, estado: 'preparado' })).toBeNull();
  });
});

describe('corregir datos desde el panel', () => {
  const editar = (datos) => enviar('editar', { codigo: CODIGO, datos });
  beforeEach(() => Object.assign(pedido, { estado: 'pagado', entrega: 'envio', nombre: 'Ana Prueba', documento: '30123456', envio_opcion: { id: 'standard_delivery:7', domicilio: { calle: 'Mitre', numero: '12', piso: '' } }, direccion: 'Mitre 12' }));

  it('cambia solo lo que llega, y solo una administradora', async () => {
    esAdmin = false;
    expect((await editar({ calle: 'Mitre', numero: '15' })).status).toBe(403);
    esAdmin = true;
    expect((await editar({ calle: 'Mitre', numero: '' })).status).toBe(400);
    expect((await editar({ calle: 'Mitre', numero: '15', piso: '1 A' })).status).toBe(200);
    expect(pedido).toMatchObject({ nombre: 'Ana Prueba', email: DATOS.email, documento: '30123456' });
    expect((await editar({ nombre: 'Eva' })).status).toBe(400);
    expect((await editar({ documento: '12' })).status).toBe(400);
    await editar({ nombre: 'Eva Prueba' });
    await editar({ documento: '31.123.456' });
    await editar({ email: 'Nuevo@Example.com' });
    expect(pedido).toMatchObject({ nombre: 'Eva Prueba', documento: '31123456', email: 'nuevo@example.com', direccion: 'Mitre 15, 1 A', envio_opcion: { id: 'standard_delivery:7', domicilio: { numero: '15' } } });
  });

  it('en Tandil la dirección es un solo texto', async () => {
    Object.assign(pedido, { entrega: 'tandil', envio_opcion: null });
    await editar({ direccion: 'Pinto 400' });
    expect(pedido).toMatchObject({ direccion: 'Pinto 400', envio_opcion: null });
  });

  it('con el envío ya creado solo deja cambiar el email', async () => {
    pedido.envio_opcion.guia = { id: 900, estado: 'documentation_ready' };
    expect((await editar({ calle: 'Mitre', numero: '15' })).status).toBe(409);
    expect((await editar({ nombre: 'Eva Prueba' })).status).toBe(409);
    expect((await editar({ email: 'nuevo@example.com' })).status).toBe(200);
    expect(pedido.envio_opcion.guia.id).toBe(900);
    pedido.envio_opcion.guia.estado = 'cancelled';
    expect((await editar({ calle: 'Mitre', numero: '15' })).status).toBe(200);
    pedido.estado = 'entregado';
    expect((await editar({ calle: 'Mitre', numero: '15' })).status).toBe(409);
  });
});

describe('envío creado en Zipnova', () => {
  const ENV_Z = { ...ENV, ZIPNOVA_TOKEN: 't', ZIPNOVA_SECRET: 's', ZIPNOVA_CUENTA: '55', RESEND_API_KEY: 'r', EMAIL_REMITENTE: 'a@munay.test' };
  const envio = (hacer) => enviar('envio', { codigo: CODIGO, hacer }, WEB, ENV_Z);
  const avisoZ = (cuerpo) => atender(new Request('https://base.test/pagos/zipnova', { method: 'POST', body: JSON.stringify(cuerpo) }), ENV_Z);
  const creados = () => llamadas.filter((l) => l.url.endsWith('/v2/shipments') && l.metodo === 'POST');

  beforeEach(() => {
    Object.assign(pedido, {
      estado: 'pagado', pagado_en: '2026-12-29T12:00:00Z', entrega: 'envio', envio: 8000, nombre: 'Ana Prueba', documento: '30123456',
      localidad: 'Azul', provincia: 'Buenos Aires', codigo_postal: '7300',
      envio_opcion: { id: 'standard_delivery:7', nombre: 'Entrega', detalle: 'Correo X', despacho: 'carrier_dropoff', domicilio: { calle: 'Mitre', numero: '12', piso: '2 B' } },
    });
    zipnova = { id: 900, status: 'documentation_ready', status_name: 'Pendiente', price_incl_tax: 7999.5, tracking: 'https://zipnova.test/900' };
  });

  it('usa el correo, el paquete y la dirección que se cotizaron', () => {
    expect(armarEnvio(pedido, ENV_Z)).toMatchObject({
      external_id: 'munay-1001-aaaaaaaa', prevent_duplicates: true, service_type: 'standard_delivery', carrier_id: 7, logistic_type: 'carrier_dropoff',
      declared_value: 2500, destination: { street: 'Mitre', street_number: '12', street_extras: '2 B', zipcode: '7300' }, packages: [{ weight: 500 }],
    });
    pedido.envio_opcion.id = 'pickup_point:233:1407';
    expect(armarEnvio(pedido, ENV_Z).destination).toEqual({ name: 'Ana Prueba', document: '30123456', email: DATOS.email, phone: DATOS.telefono, point_id: 1407 });
    expect(() => armarEnvio({ ...pedido, entrega: 'retiro' }, ENV_Z)).toThrow(/no va por Zipnova/);
    expect(() => armarEnvio({ ...pedido, envio_opcion: { id: 'andreani:domicilio' } }, ENV_Z)).toThrow(/no va por Zipnova/);
  });

  it('la compra guarda la calle y el número por separado', async () => {
    zipnova = { all_results: [resultado('standard_delivery', 8000, { logistic_type: 'carrier_dropoff' })] };
    await enviar('crear', { items: [{ variante: VARIANTE, cantidad: 2 }], datos: CON_ENVIO, envio: { id: 'standard_delivery:7', precio: 8000 } }, WEB, ENV_Z);
    expect(llamo('crear_pedido')[0].cuerpo.p_datos.envioOpcion).toMatchObject({ despacho: 'carrier_dropoff', domicilio: { calle: 'Calle', numero: '123' } });
  });

  it('solo una administradora, y solo un pedido pagado', async () => {
    esAdmin = false;
    expect((await envio('crear')).status).toBe(403);
    esAdmin = true;
    pedido.pagado_en = null;
    expect((await envio('crear')).status).toBe(409);
    expect(creados()).toHaveLength(0);
  });

  it('no crea dos veces, salvo que el anterior se haya anulado', async () => {
    expect(await (await envio('crear')).json()).toEqual({ guia: { id: 900, estado: 'documentation_ready', nombre: 'Pendiente', costo: 7999.5 } });
    expect(pedido).toMatchObject({ estado: 'pagado', seguimiento: 'https://zipnova.test/900', envio_opcion: { id: 'standard_delivery:7' } });
    await envio('crear');
    expect(creados()).toHaveLength(1);
    zipnova.status = 'cancelled';
    await envio('crear');
    expect(creados()).toHaveLength(2);
  });

  it('baja la etiqueta aunque no haya guía de despacho', async () => {
    expect((await envio('etiqueta')).status).toBe(409);
    await envio('crear');
    expect(await (await envio('etiqueta')).json()).toEqual({ etiqueta: 'JVBERi0x', documento: null });
  });

  it('el aviso hace avanzar el pedido una sola vez y nunca hacia atrás', async () => {
    await envio('crear');
    // Lo que diga el aviso no importa: vale lo que responde Zipnova
    await avisoZ({ data: { shipment_id: 900, status_code: 'delivered' } });
    expect(pedido.estado).toBe('pagado');
    zipnova.status = 'admitted';
    await avisoZ({ data: { shipment_id: 900 } });
    await avisoZ({ data: { shipment_id: 900 } });
    expect(pedido.estado).toBe('enviado');
    expect(llamo('resend').map((l) => l.cuerpo.subject)).toEqual(['En camino · Pedido #1001']);
    zipnova.status = 'delivered';
    await avisoZ({ data: { shipment_id: 900 } });
    zipnova.status = 'in_transit';
    await avisoZ({ data: { shipment_id: 900 } });
    expect(pedido.estado).toBe('entregado');
  });

  it('ignora envíos ajenos sin consultar a Zipnova, y pide reintento si algo falla', async () => {
    conGuia = false;
    expect((await avisoZ({ data: { shipment_id: 5 } })).status).toBe(200);
    expect((await avisoZ({ data: { shipment_id: '5&x=1' } })).status).toBe(200);
    expect(llamo('zipnova.com.ar')).toHaveLength(0);
    conGuia = true;
    zipnova = { error: 500 };
    expect((await avisoZ({ data: { shipment_id: 900 } })).status).toBe(500);
  });
});
