# Checkout y envíos · decisiones y diseño

Estado al 28/12/2026: **diseño, todavía sin programar**. Es el detalle de la
Fase 3 del [plan de crecimiento](PLAN-CRECIMIENTO.md).

## 1. Decisiones

| Tema | Decisión | Estado |
|---|---|---|
| **Envíos en Tandil (CP 7000)** | **Gratis, siempre.** No se consulta a ningún correo. | Decidido |
| Medio de cobro | Mercado Pago Checkout Pro | Decidido |
| Info de compra | No se publica todavía | Decidido |
| Agregador de envíos | Zipnova es el candidato | Munay consulta antes de decidir |
| Envíos fuera de Tandil | Sin costo de integración ni abono mensual | Requisito |
| Reserva de la pieza al pagar | 30 minutos | Propuesta |
| Pago en efectivo (Rapipago, Pago Fácil) | No ofrecerlo al principio: se acredita tarde y la reserva vence antes | Propuesta |

## 2. Envíos

### Reglas

1. **CP 7000 (Tandil): $0.** Se resuelve en el servidor, antes de llamar a un correo.
2. Resto del país: cotización por código postal, a domicilio o a sucursal.
3. Si la cotización falla o tarda más de 3–4 segundos, se usa una tabla propia por zonas.
4. El costo lo calcula siempre el servidor y se suma antes de ir a Mercado Pago.

### Opciones revisadas

| Opción | Costo de integración | Correos | Plazo de entrega |
|---|---|---|---|
| **Zipnova** (antes Zippin) | Gratis: plan Starter, con API y sin límite de envíos | Varios | Sí |
| **Correo Argentino (MiCorreo)** | Gratis; las credenciales se gestionan con un ejecutivo comercial | Uno | No figura en el ejemplo oficial |
| **Envia.com** | No publica precios; funciona con saldo prepago | Varios | Sí |
| **Envíopack** | No publica precios | Varios | Sí |
| **Tabla propia por zonas** | Gratis | – | Escrito a mano |

### Paquete estándar

- 20 × 15 × 5 cm y 300 g. Falta confirmarlo con el embalaje real.
- No duplicar el alto automáticamente desde 5 piezas: con el divisor habitual de
  5.000, 20 × 15 × 10 cm cuenta como 0,6 kg y puede pasar de escala.

### Preguntas para Zipnova

- [ ] ¿El plan Starter cobra comisión por envío o pide saldo mínimo?
- [ ] ¿Qué correos incluye despachando desde Tandil (CP 7000)?
- [ ] ¿Se pueden llevar los paquetes a una sucursal, sin mínimo de envíos?
- [ ] ¿El seguro cubre joyas? ¿Cuánto cuesta y hasta qué monto?
- [ ] ¿Hay un ambiente de pruebas?

## 3. Checkout Pro

### Recorrido

1. Carrito (sale de "Mi consulta") → datos de la clienta → entrega.
2. La función `crear-pago` lee precios y stock de la base, calcula el envío,
   guarda el pedido, reserva las piezas y crea la orden en Mercado Pago.
3. La clienta paga en Mercado Pago y vuelve a la web.
4. La función `aviso-mercadopago` recibe el aviso, valida la firma, consulta la
   orden y, si está pagada, confirma el pedido y registra la venta.
5. El pedido aparece en la pestaña **Pedidos** del panel.

### Reglas de seguridad

- El Access Token y la firma secreta viven solo en los secretos de Supabase.
- El navegador manda productos, cantidades, código postal y opción de entrega,
  **nunca precios**.
- Que la clienta vuelva a la página de "aprobado" no confirma nada: solo vale lo
  que responde Mercado Pago al servidor.
- Los avisos pueden llegar repetidos: cada pedido se confirma una sola vez.
- Se compara el monto pagado con el del pedido.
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

**A comprobar al programar:** el vencimiento mínimo permitido, el estado que toma
una orden vencida, qué valor excluye el efectivo, si las direcciones de regreso
aceptan `#` (la web lo usa en sus rutas), el armado exacto de la firma y el
endpoint de devoluciones.

### Etapas

1. **Base:** pedidos y reservas (migración 13), más las dos funciones.
2. **Web:** carrito, datos, entrega (Tandil gratis, retiro o "a coordinar") y
   pantallas de resultado.
3. **Panel:** pestaña Pedidos (pagado → preparado → enviado → entregado).
4. **Prueba completa** en un proyecto de Supabase aparte, con tarjetas de prueba.
5. **Producción:** credenciales reales, una compra real chica y su devolución.
6. **Envíos con cotización**, cuando esté elegido el proveedor.

WhatsApp queda disponible en todo momento.

### Qué falta de parte de Munay

- [ ] Aplicación creada en Mercado Pago Developers (Checkout Pro), con la cuenta que cobra.
- [ ] Un segundo proyecto de Supabase, solo para pruebas.
- [ ] Access Token de prueba y firma secreta, cargados como secretos en Supabase.
- [ ] Comisión y plazo de acreditación elegidos en Mercado Pago.
- [ ] Cuotas: cuántas, y si se ofrecen sin interés.
- [ ] Unidades cargadas en los productos que se vendan online.
- [ ] Textos de envíos, cambios y devoluciones, antes de cobrar online.
- [ ] Facturación de las ventas online, a consultar con quien lleve la contabilidad.

## Fuentes

- [Checkout Pro: crear la orden](https://www.mercadopago.com.ar/developers/es/docs/checkout-pro-orders/create-order)
- [Checkout Pro: avisos](https://www.mercadopago.com.ar/developers/es/docs/checkout-pro-orders/notifications)
- [Checkout Pro: compra de prueba](https://www.mercadopago.com.ar/developers/es/docs/checkout-pro-orders/integration-test/test-purchase-with-card)
- [Zipnova: precios](https://www.zipnova.com/zipnova-envios/precios-zipnova-envios-ar/) y [cotización](https://docs.zipnova.com/envios/recursos-api/envios/cotizar-envios.md)
- [MiCorreo: integración](https://www.correoargentino.com.ar/MiCorreo/public/contact)
- [Envia.com: precios](https://envia.com/es-AR/precios)
- [Envíopack: cotización](https://developers.enviopack.com.ar/cotiza-un-envio)
