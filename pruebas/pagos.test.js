/**
 * Función `pagos` (supabase/functions/pagos): se simulan Mercado Pago y la
 * base, y se comprueba que un pedido solo se confirme cuando corresponde.
 * @vitest-environment node
 */

import { createHmac } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { armarOrden, atender, codigoPostalCorto, htmlEmail, leerOpciones, opcionesAndreani, paqueteDe, textoAviso, validarCompra } from '../supabase/functions/pagos/index.ts';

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

beforeEach(() => {
  pedido = pedidoBase();
  orden = { id: 'ORD1', status: 'created', external_reference: CODIGO, checkout_url: 'https://mp.test/pagar', total_paid_amount: '2500.00' };
  llamadas = [];
  andreani = null;
  avisos = [];
  esAdmin = true;
  resend = 200;
  zipnova = { all_results: [resultado('standard_delivery', 7999.5)] };
  vi.stubGlobal('fetch', vi.fn(async (url, opciones = {}) => {
    const cuerpo = opciones.body ? JSON.parse(opciones.body) : undefined;
    llamadas.push({ url: String(url), metodo: opciones.method ?? 'GET', cuerpo });
    const dar = (datos, status = 200) => new Response(JSON.stringify(datos), { status });
    if (url.startsWith('https://api.mercadopago.com')) return orden.error ? dar({}, 500) : dar(orden);
    if (url.includes('zipnova')) return zipnova ? dar(zipnova) : dar({}, 500);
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
    if (url.includes('/rpc/crear_pedido') || url.includes('/rpc/pedido_completo')) return dar(pedido);
    if (url.includes('/rest/v1/pedidos?mp_orden=')) return dar(url.includes('ORD1&') ? [pedido] : []);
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
  });

  it('sin configurar no manda nada, y si falla el pedido sigue y se puede reintentar', async () => {
    cobrar();
    expect((await avisar()).status).toBe(200);
    expect(llamo('pedido_avisos')).toHaveLength(0);
    resend = 500;
    expect((await avisar('ORD1', 'secreto', CON_EMAIL)).status).toBe(200);
    expect(avisos).toEqual([]);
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
    expect(html).toContain('Olavarria · Gral Paz 2973');
    expect(html).not.toContain('<b>AR1');
    expect(textoAviso(ped).texto).toMatch(/DNI/);
    expect(textoAviso({ ...ped, estado: 'preparado' })).toBeNull();
  });
});
