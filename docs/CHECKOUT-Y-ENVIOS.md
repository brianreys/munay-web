# Checkout y envíos · decisiones y diseño

Detalle técnico de la compra online. **El recorrido completo, qué está probado y qué falta están en
[FLUJO-DE-COMPRA.md](FLUJO-DE-COMPRA.md).** Corresponde a la Fase 3 del [plan de crecimiento](PLAN-CRECIMIENTO.md).

## 1. Decisiones

| Tema | Decisión | Estado |
|---|---|---|
| **Tandil (CP 7000)** | **Solo punto de retiro, gratis.** No se consulta a ningún correo. | Decidido |
| Medio de cobro | Mercado Pago Checkout Pro, transferencia, o efectivo con retiro en Tandil | Decidido |
| Info de compra | Se publica junto con la compra online, sin "Cuidados de la pieza" | Decidido |
| Agregador de envíos | Zipnova: cotiza con precios reales en el proyecto de pruebas | Integrado para cotizar |
| Correos que se ofrecen | Solo Correo Argentino, con precios reales de Zipnova. Andreani apagado | Decidido |
| Envíos fuera de Tandil | Sin costo de integración ni abono mensual | Requisito |
| Reserva de la pieza al pagar | 15 minutos para pagar, 20 de reserva | Decidido |
| Pago en efectivo (Rapipago, Pago Fácil) | No ofrecerlo al principio: se acredita tarde y la reserva vence antes | Propuesta |

## 2. Envíos

### Reglas

1. **CP 7000 (Tandil): $0.** Se resuelve en el servidor, antes de llamar a un correo.
2. Resto del país: cotización por código postal, a domicilio o a sucursal.
3. Si la cotización falla o tarda más de 6 segundos, se puede comprar igual y el envío
   queda "a coordinar" por email, sin cobrarlo. (Una tabla propia por zonas evitaría
   esto, pero hay que mantener los precios a mano.)
4. El costo lo calcula siempre el servidor y se suma antes de ir a Mercado Pago.

### Opciones revisadas

| Opción | Costo de integración | Correos | Plazo de entrega |
|---|---|---|---|
| **Zipnova** (antes Zippin) | Gratis: plan Starter, con API y sin límite de envíos | Varios | Sí |
| **Correo Argentino (MiCorreo)** | Gratis; las credenciales se gestionan con un ejecutivo comercial | Uno | No figura en el ejemplo oficial |
| **Envia.com** | No publica precios; funciona con saldo prepago | Varios | Sí |
| **Envíopack** | No publica precios | Varios | Sí |
| **Tabla propia por zonas** | Gratis | – | Escrito a mano |

### Cómo funciona

- `pagos/cotizar` consulta a Zipnova con el destino, el paquete estándar y el valor
  de las piezas (para el seguro). Muestra todos los correos que ofrezca la cuenta, cada uno a
  domicilio y con hasta 3 sucursales. En los registros de la función queda qué ofreció
  Zipnova y por qué se descartó alguno.
- Al pagar se vuelve a cotizar en el servidor: si el costo cambió, se avisa y no se cobra.
- Se cobra el precio con impuestos, redondeado al peso hacia arriba.
- Se pide el DNI de quien recibe porque Zipnova lo exige para crear el envío.
- El envío y la etiqueta se crean con un botón en Pedidos (ver «Crear el envío en Zipnova»).

**Secretos en Supabase** (Configuración → Integraciones → Gestionar credenciales y
webhooks, en Zipnova): `ZIPNOVA_TOKEN`, `ZIPNOVA_SECRET`, `ZIPNOVA_CUENTA` (número de
cuenta) y, si hay más de un domicilio de despacho, `ZIPNOVA_ORIGEN`.

**Primeras cotizaciones reales** (28/12/2026, desde Tandil, 300 g, pieza de $16.000, con
impuestos). Muestran solo la opción más barata
de cada tipo, que fue siempre Correo Argentino:

| Destino | Sucursal | Domicilio | Llega |
|---|---|---|---|
| Olavarría (7400) | $12.995 | $18.067 | 6/1 |
| Palermo, CABA (1425) | $12.995 | $18.067 | 6/1 |
| Córdoba (5000) | $12.995 | $18.067 | 8/1 |
| Ushuaia (9410) | $13.500 | $18.185 | 13/1 |

Para probar en la compu: `npx vite --mode pruebas` (usa `.env.pruebas.local`, que no se sube).

### Andreani (tabla de precios) · APAGADO

No se ofrece. El código queda listo: se enciende con el secreto `ANDREANI` = `si`.

La cuenta pyme no ofrece credenciales para una web propia (solo WooCommerce y
Tiendanube). Mientras Andreani responde, se usa una tabla en la función `pagos`
(`ANDREANI`) con los precios finales del cotizador del 28/12/2026, desde Tandil:

| Destino de la sucursal | Sucursal | Domicilio | Comprobado en |
|---|---|---|---|
| Buenos Aires, CABA y Córdoba | $11.387 | $14.703 | Olavarría, CABA (también 1 kg), Córdoba |
| Río Negro | $12.493 | $16.028 | Bariloche |
| Resto del país | $12.526 | $16.805 | Salta y Ushuaia |

- Se cotizó declarando $30.000. Falta ver si un valor mayor cambia el precio.
- Las provincias sin comprobar usan el precio más alto, para no cobrar de menos.
- Las sucursales salen solas de la lista pública de Andreani: la que atiende el
  código postal y hasta dos más a menos de 15 km. Si no hay cobertura, no se ofrece.
- No muestra fecha de llegada: el cotizador no la dio.
- El envío se carga y se paga a mano en andreani.com.
- **Si Andreani aumenta, hay que actualizar la tabla** o la diferencia la paga Munay.
- Para reemplazarla por precios automáticos (`GET apis.andreani.com/v1/tarifas`)
  hacen falta número de cliente y de contrato; para crear envíos, usuario y contraseña de API.

### Paquete estándar

Medidas del paquete cerrado, según las piezas del pedido (`paqueteDe`, en la función `pagos`):

| Piezas | Medidas | Peso |
|---|---|---|
| 1 o 2 | 20 × 10 × 5 cm | 500 g |
| 3 | 20 × 10 × 5 cm | 700 g |
| 4 | 20 × 10 × 5 cm | 800 g |
| 5 | 20 × 10 × 5 cm | 1 kg |
| 6 a 10 | 20 × 10 × 10 cm | 1,5 kg |

- Con más de 10 piezas se cotiza igual que con 10.
- El envío se crea en Zipnova con estas mismas medidas. Si se carga a mano, hay que ponerlas igual.

### Preguntas para Zipnova

- [x] ¿El plan Starter cobra comisión por envío? No: descuenta el envío del saldo cargado en la cuenta.
- [ ] ¿Qué correos incluye despachando desde Tandil (CP 7000)?
- [ ] ¿Se pueden llevar los paquetes a una sucursal, sin mínimo de envíos?
- [ ] ¿El seguro cubre joyas? ¿Cuánto cuesta y hasta qué monto?
- [ ] ¿Hay un ambiente de pruebas?

## 3. Checkout Pro

### Recorrido

1. Carrito (sale de "Mi consulta") → datos de la clienta → entrega.
2. La función `pagos/crear` lee precios y stock de la base, calcula el envío,
   guarda el pedido, reserva las piezas y crea la orden en Mercado Pago.
3. La clienta paga en Mercado Pago y vuelve a la web.
4. La función `pagos/aviso` recibe el aviso, valida la firma, consulta la
   orden y, si está pagada, confirma el pedido y registra la venta.
5. El pedido aparece en la pestaña **Pedidos** del panel.

### Reglas de seguridad

- El Access Token y la firma secreta viven solo en los secretos de Supabase.
- El navegador manda productos, cantidades, código postal y opción de entrega,
  **nunca precios**.
- Que la clienta vuelva a la página de "aprobado" no confirma nada: solo vale lo
  que responde Mercado Pago al servidor.
- Los avisos pueden llegar repetidos: cada pedido se confirma una sola vez.
- Se compara el monto pagado con el del pedido, sin contar el interés de las cuotas.
- Límite de pedidos sin pagar por persona, para que nadie bloquee el stock.

### Stock

- Al iniciar el pago se descuentan las unidades (reserva). Si vence o se rechaza
  sin otro intento, vuelven.
- Si un pago se aprueba con la reserva vencida, se intenta descontar otra vez. Si
  ya no hay stock, el pedido queda marcado para resolver a mano (devolver o rehacer).
- Los productos "sin contar" no se pueden reservar: conviene cargarles unidades.

### Datos técnicos (documentación de Mercado Pago, diciembre 2026)

- `POST https://api.mercadopago.com/v1/orders` con `type: "online"`,
  `processing_mode: "manual"`, `total_amount`, `external_reference`,
  `payer.email`, `items` y el encabezado `X-Idempotency-Key`. Devuelve `checkout_url`.
- `total_amount` tiene que ser igual a la suma de los ítems. No figura un campo de
  envío, así que va como un ítem más.
- Vencimiento: `expiration_time`, en formato ISO 8601 (el ejemplo es `P1D`).
- Regreso a la web: `config.online.success_url`, `failure_url`, `pending_url` y `auto_return`.
- Medios excluidos: `config.payment_method.not_allowed_types`.
- Pago acreditado: `status: "processed"` y `status_detail: "accredited"`.
- Aviso: evento "Order (Mercado Pago)", encabezado `x-signature`. Hay que responder
  200 o 201 en menos de 22 segundos.

- Firma del aviso: HMAC-SHA256 de `id:<data.id en minúsculas>;request-id:<x-request-id>;ts:<ts>;`.
- Cancelar: `POST /v1/orders/{id}/cancel`. Devolver: `POST /v1/orders/{id}/refund` (hasta 180 días).
- El regreso usa `/?pedido=CODIGO` (sin `#`) y la web lo pasa a `#/pedido/CODIGO`.

**Comprobado con Mercado Pago (28 y 29/12/2026):** acepta el vencimiento de 30 minutos, los medios
excluidos `ticket` y `atm` y `localhost` como regreso; el aviso llega y confirma el pedido; en cuotas,
el interés se suma a lo pagado y no cambia el valor del pedido.
Con una tarjeta rechazada la orden sigue abierta y se puede pagar con otra.
Al devolver el pago, el aviso llega, el pedido pasa a "Devuelto" y se anula la venta (migración 15).

### Etapas

1. **Base:** migración 13 y función `pagos`. *Probado con tarjetas de prueba.*
2. **Web:** datos, entrega (Tandil gratis, retiro o a coordinar) y página del
   pedido. *Programado; en dev el pago es simulado.*
3. **Prueba completa** en un proyecto de Supabase aparte, con tarjetas de prueba.
4. **Panel:** pestaña Pedidos (pagado → preparado → enviado → entregado). *Programado.*
5. **Avisos:** email automático (ver abajo). *Resend configurado en el proyecto de pruebas.*
6. **Producción:** textos legales y botón de arrepentimiento, credenciales
   reales, una compra real chica y su devolución.
7. **Envíos con cotización.** *Probado con Zipnova en el proyecto de pruebas. En dev (tanda-2) los costos son inventados.*

### Avisos a la clienta

- Solo por email. No hace falta cuenta ni contraseña para comprar.
- Los manda la función `pagos` con Resend. Plan gratis: 100 por día. Sin configurar, no se manda nada.
- Cada email sale una sola vez (tabla `pedido_avisos`). Si falla, el pedido sigue igual y se puede
  mandar desde el panel.

| Momento | A quién compró | A Munay |
|---|---|---|
| Pago acreditado | Recibimos tu compra (automático) | Nueva venta, con todos los datos (automático) |
| Pago con un problema | – | Revisar el pedido (automático) |
| Listo para retirar | Sí, solo si retira en Tandil (desde el panel) | – |
| Enviado, con el seguimiento | Sí (desde el panel) | – |
| Entregado | Sí (desde el panel) | – |

**Configurar Resend**

1. Crear la cuenta en resend.com y agregar el dominio `munaypiezas.com.ar`.
2. Tocar "Sign in to Cloudflare" y autorizar: carga los registros DNS solo (el dominio ya usa Cloudflare).
3. API Keys → crear una con permiso de envío.
4. Supabase → Edge Functions → Secrets: `RESEND_API_KEY`, `EMAIL_REMITENTE`
   (`Pedidos Munay <pedidos@munaypiezas.com.ar>`), `EMAIL_AVISOS` (casilla que recibe las ventas y las
   respuestas) y, si los links tienen que ir a otra web que la primera de `ORIGENES`, `WEB`.

**Más adelante: recibir emails en el dominio.** `pedidos@munaypiezas.com.ar` hoy solo envía: lo que se
escriba directo a esa dirección no llega. Cloudflare → Email Routing lo reenvía gratis a `munaypiezas@gmail.com`.
Mientras tanto, los emails muestran el WhatsApp y el Gmail de Munay.

**Los avisos de Zipnova.** También le escribe a quien recibe: al crear el envío, al despacharlo, al llegar
a la sucursal y si cambia la fecha. Se encienden y apagan en Configuración → Opciones de cuenta. Para no
repetir, conviene apagar "creado" y "despachado" y dejar "llegó al punto de retiro" y "cambió la fecha".

**Corregir datos** (pestaña Pedidos). Quien compra no puede cambiar su pedido: escribe por WhatsApp y se corrige
desde el panel. Con el lápiz se cambian nombre, DNI, email, teléfono y dirección. La localidad, el código postal y la sucursal no,
porque definen el costo que ya se pagó. Con el envío creado en Zipnova o ya despachado, solo el email: Zipnova
no permite cambiar los datos, hay que anular el envío, corregir y crear otro.

**Crear el envío en Zipnova** (pestaña Pedidos). *Programado; falta probarlo con un envío real.*

- "Crear envío en Zipnova" usa el correo, la sucursal o dirección, las medidas y el valor que se cotizaron.
  **Se descuenta del saldo**, y después los datos no se pueden cambiar: hay que anularlo en Zipnova y crear otro.
- Un segundo clic no crea otro envío. Sí se puede crear otro si el anterior se anuló o venció (18 días sin despachar).
- "Descargar etiqueta" baja el PDF y, si el correo la usa, la guía de despacho.
- Cuando el correo recibe el paquete, el pedido pasa solo a "enviado", y al entregarse, a "entregado". Sale
  nuestro email en cada paso. Para eso hay que cargar el webhook: Zipnova → Configuración → Integraciones →
  Gestionar credenciales y webhooks → tópico `status`, URL `https://<proyecto>.supabase.co/functions/v1/pagos/zipnova`.
  Sin webhook, el botón "Actualizar envío" hace lo mismo.
- Los avisos de Zipnova no vienen firmados: solo se usa el número de envío, y el estado se le pregunta a Zipnova.
- No hay modo de prueba: cada envío creado es real. El costo queda a la vista en el pedido.
- Lo que va por Tandil o "a coordinar" no pasa por Zipnova.

### Validaciones de la compra

| Dato | Control | ¿Impide seguir? |
|---|---|---|
| Email | Formato, y sugerencia si el dominio parece mal escrito | Formato sí, sugerencia no |
| Nombre | Nombre y apellido, sin números | Sí |
| Teléfono | 10 números con código de área, que es 11 o empieza con 2 o 3 (acepta +54, 9, 0 y 15) | Sí |
| Código postal | Tiene que existir (`public/cp`). El mismo campo busca por ciudad | Sí, con link a WhatsApp |
| Localidad y provincia | Se eligen de la lista de ese código postal, o "Otra localidad" | Sí |
| Calle | Se busca en Georef, el servicio de direcciones del Estado | No: le faltan calles, solo avisa |
| Número | Un número o S/N | Sí |
| DNI | 7 u 8 números | Sí |

- La dirección se pide solo si el pedido va a un domicilio: para retirar en sucursal Zipnova no la necesita.
- **Zipnova no valida el código postal:** con 9999, que no existe, cotizó un envío a Navarro.
- La función `pagos` repite los controles, salvo la existencia exacta del código y la calle.
- A Georef se le manda solo la calle y la localidad, sin número ni datos personales.
- Los datos de `public/cp` salen de la lista pública de Andreani y de Georef. Para actualizarlos:
  `node scripts/generar-localidades.mjs`.
- WhatsApp se descartó: para que sea automático hay que pagar la API de Meta.

### Puesta en marcha

1. Supabase → SQL Editor: ejecutar `13-pedidos-online.sql`, `14-seguimiento-de-pedidos.sql` y `15-devoluciones.sql`.
2. Supabase → Edge Functions: crear la función `pagos` con el contenido de
   `supabase/functions/pagos/index.ts` y **desactivar "Verify JWT"**.
3. Edge Functions → Secrets: `MP_ACCESS_TOKEN`, `MP_FIRMA_SECRETA`, `ORIGENES`
   (direcciones de la web separadas por coma, sin barra final) y, si se quiere
   limitar las cuotas, `MP_CUOTAS`.
4. Mercado Pago → Webhooks: `https://<proyecto>.supabase.co/functions/v1/pagos/aviso`,
   evento "Order (Mercado Pago)".
5. La compra aparece en la web solo si se compila con `VITE_PAGOS_ONLINE=si`.

Con la compra encendida, el producto tiene un solo botón, "Agregar al carrito".
Sin stock, queda "Consultar disponibilidad" por WhatsApp.

### Qué falta de parte de Munay

- [x] Aplicación creada en Mercado Pago Developers (Checkout Pro).
- [x] Un segundo proyecto de Supabase, solo para pruebas.
- [x] Access Token de prueba y firma secreta, cargados como secretos en Supabase.
- [x] Cuenta de Resend con el dominio verificado.
- [ ] Comisión y plazo de acreditación elegidos en Mercado Pago.
- [ ] Cuotas: cuántas, y si se ofrecen sin interés.
- [ ] Unidades cargadas en los productos que se vendan online.
- [ ] Datos de quien vende y aprobación de los Términos de compra, antes de cobrar online.
- [ ] Facturación de las ventas online, a consultar con quien lleve la contabilidad.

## Fuentes

- [Checkout Pro: crear la orden](https://www.mercadopago.com.ar/developers/es/docs/checkout-pro-orders/create-order)
- [Checkout Pro: avisos](https://www.mercadopago.com.ar/developers/es/docs/checkout-pro-orders/notifications)
- [Checkout Pro: compra de prueba](https://www.mercadopago.com.ar/developers/es/docs/checkout-pro-orders/integration-test/test-purchase-with-card)
- [Zipnova: precios](https://www.zipnova.com/zipnova-envios/precios-zipnova-envios-ar/) y [cotización](https://docs.zipnova.com/envios/recursos-api/envios/cotizar-envios.md)
- [Zipnova: crear envíos](https://docs.zipnova.com/envios/recursos-api/envios/crear-envios.md), [webhooks](https://docs.zipnova.com/envios/recursos-api/cuentas-y-origenes/webhooks.md) y [avisos al destinatario](https://ayuda.zipnova.com/env%C3%ADo-de-notificaciones-autom%C3%A1ticas-al-destinatario)
- [Resend: dominio en Cloudflare](https://resend.com/docs/knowledge-base/cloudflare.md)
- [Baymard: usabilidad del checkout](https://baymard.com/learn/checkout-flow-ux-optimization)
- [Tiendanube: emails automáticos](https://ayuda.tiendanube.com/es_AR/mensajes-automatizados/cuales-son-los-emails-automaticos-que-se-envian-a-mi-cliente)
- [MiCorreo: integración](https://www.correoargentino.com.ar/MiCorreo/public/contact)
- [Envia.com: precios](https://envia.com/es-AR/precios)
- [Envíopack: cotización](https://developers.enviopack.com.ar/cotiza-un-envio)
