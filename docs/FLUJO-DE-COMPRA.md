# Compra online de punta a punta

Cómo funciona hoy, del carrito a la entrega, y qué falta para venderla. Actualizado el 29/12/2026.

**Está solo en dev y en el proyecto de pruebas. En munaypiezas.com.ar se sigue consultando por WhatsApp.**
El detalle técnico, los precios y los secretos están en [CHECKOUT-Y-ENVIOS.md](CHECKOUT-Y-ENVIOS.md).

## El recorrido

```mermaid
flowchart TD
  A[Carrito] --> B[Datos y entrega]
  B --> C[Se cotiza el envío]
  C --> D[Se crea el pedido y se apartan las piezas]
  D --> E{Pago en Mercado Pago}
  E -->|Aprobado| F[Pedido pagado]
  E -->|Rechazado| E
  E -->|Vencido| G[Las piezas vuelven al stock]
  F --> H[Se registra en Ventas]
  F --> I[Emails: compra recibida y nueva venta]
  F --> J[Preparar]
  J -->|Correo| K[Crear envío en Zipnova y pegar la etiqueta]
  K --> L[Enviado]
  J -->|Envío en Tandil| L
  J -->|Retiro en Tandil| M[Entregado]
  L --> M
```

### 1. Carrito

- "Agregar al carrito" guarda la pieza y la cantidad en el navegador. No aparta stock.
- No deja elegir más unidades que las disponibles. Lo que se quedó sin stock no se cobra.
- Una pieza sin stock muestra "Consultar disponibilidad", por WhatsApp.
- Se vacía solo cuando el pago está confirmado.

### 2. Datos y entrega

Sin cuenta ni contraseña. Si se recarga la página, lo escrito sigue ahí.

| Entrega | Costo | Qué se pide además del contacto |
|---|---|---|
| Envío por correo, a domicilio | Lo cotiza Zipnova | DNI, localidad, calle y número |
| Envío por correo, a una sucursal | Lo cotiza Zipnova | DNI, localidad y sucursal |
| Punto de retiro en Tandil | Gratis, se coordina después de la compra | Nada |

El código postal o la ciudad se puede cargar en cualquier producto (debajo de la descripción), y queda recordado para
los demás y para la compra. El retiro en Tandil aparece siempre; con el 7000 es la única opción.

Se busca por código postal o por ciudad. Si Zipnova no responde, se puede comprar igual: el pedido queda
"a coordinar" y el envío no se cobra.

### 3. Costo del envío

- Zipnova cotiza Correo Argentino con el destino, el valor de los productos (para el seguro) y el paquete
  según la cantidad de piezas.
- Es el precio de la cuenta de Munay, con impuestos y redondeado al peso hacia arriba.
- Al pagar se vuelve a cotizar. Si cambió, se avisa y no se cobra.

### 4. Pago

1. El servidor lee los precios de la base, crea el pedido y **aparta las piezas**: 15 minutos para pagar, 20 de reserva.
2. La persona paga en la página de Mercado Pago. Ahí no se ofrece efectivo (Rapipago y similares), porque se acredita tarde.
3. Mercado Pago avisa al servidor, que le consulta la orden. **Solo eso confirma el pago**, no volver a la web.

| Resultado | Qué pasa |
|---|---|
| Aprobado | Pedido pagado, venta registrada y emails |
| Rechazado | No se cobra. El pedido sigue abierto hasta que vence, y la página ofrece "Intentar de nuevo" con otro medio |
| Vencido | Las piezas vuelven al stock |
| En revisión de Mercado Pago | Sigue esperando y la pieza queda apartada hasta 48 horas |
| Se cobró menos, o se pagó tarde y ya no hay stock | "Para revisar": se resuelve a mano |
| Devolución total, sin despachar | "Devuelto": la venta se anula y las piezas vuelven al stock, todo solo |
| Devolución total, ya despachado o entregado | "Devuelto": la venta se anula sola. Las piezas vuelven al stock al tocar "La pieza volvió" |
| Devolución parcial, reclamo o contracargo | "Para revisar": hay que corregir la venta y el stock a mano |

**Transferencia o efectivo** (migración 16). El efectivo solo se habilita con el retiro en Tandil.

1. El pedido queda **"A cobrar"**: las piezas salen del stock y **no se liberan solas**.
2. La venta se carga en Ventas como "Cobro pendiente", y salen los emails a quien compró y a Munay.
3. En Pedidos, **Cobrar** le pone el medio real a la venta. **Cancelar el pedido** la anula y devuelve las piezas.
4. Si después hay que devolver el dinero, se cierra con "Devolví el pago".

Cada persona puede tener hasta 3 pedidos sin pagar.

**Cuotas:** el producto muestra el valor de cada cuota para una Visa. El total y el CFT se ven en Mercado Pago. Si no
responde, no se muestra nada.

### 5. Ventas y stock

**Cada pedido pagado se carga solo en Ventas.** No hay que cargarlo a mano.

- Una línea por producto y otra por el envío, agrupadas en la misma venta.
- Medio de pago "Mercado Pago", el nombre de quien compró y la nota "Pedido online #número".
- El stock ya se descontó al apartar las piezas: no se descuenta dos veces.

Lo que **no** hace:

- No descuenta la comisión de Mercado Pago ni lo que cobra Zipnova: Ventas muestra lo que pagó la persona.
- Un pedido "Para revisar" no se registra. Si al final se entrega, hay que cargar la venta.
- Cambiar el estado o los datos de un pedido no modifica la venta.
- Anular la venta no devuelve la plata ni cancela el pedido. La devolución se hace en Mercado Pago, y la venta se anula sola.
- Si la venta ya se había anulado a mano, la devolución no vuelve a sumar las piezas.
- La devolución no anula el envío en Zipnova: el panel avisa si sigue creado.

### 6. Pedidos en el panel

| Estado | Qué se hace |
|---|---|
| Para revisar | Leer el motivo y resolverlo. Si se devolvió todo el pago: "Devolví el pago: cerrar el pedido" |
| Devuelto, con piezas por volver | Al recibirlas, tocar "La pieza volvió" |
| A cobrar | Al recibir la plata, tocar "Cobrar". Si no se concreta, "Cancelar el pedido" |
| Para preparar | Revisar los datos y armar el paquete |
| Preparado | Despacharlo, o avisar que se puede retirar |
| En camino | Nada: lo entrega el correo, o Munay en Tandil |
| Entregado | Listo |

- **Corregir un dato:** el lápiz al lado de nombre, DNI, email, teléfono o dirección. La localidad, el código
  postal y la sucursal no se cambian, porque definen el costo que ya se pagó.
- **Crear envío en Zipnova:** crea el envío real y lo descuenta del saldo. Desde ahí solo se puede cambiar el
  email. Para corregir otra cosa: anularlo en Zipnova, "Actualizar envío", corregir y crear otro.
- **Descargar etiqueta:** se imprime, se pega en el paquete y se lleva a la sucursal del correo.
- Cuando el correo recibe el paquete, el pedido pasa solo a "En camino" y, al entregarse, a "Entregado".
- Los envíos en Tandil y los retiros se avanzan a mano.

### 7. Emails

| Momento | A quien compró | A Munay | Cómo sale |
|---|---|---|---|
| Pedido por transferencia o en efectivo | Recibimos tu pedido, con cómo pagar | Pedido a cobrar | Solo |
| Pago aprobado | Recibimos tu compra | Nueva venta, con los datos | Solo |
| Pago con un problema, devolución parcial o reclamo | – | Revisar el pedido | Solo |
| Devolución total | – | Devolución | Solo |
| Preparado | Listo para retirar (solo retiro en Tandil) | – | Al marcarlo en el panel |
| En camino | En camino, con el seguimiento | – | Solo con Zipnova, o al marcarlo |
| Entregado | Entregado | – | Solo con Zipnova, o al marcarlo |
| Botón de arrepentimiento | Código de gestión | Pidieron cancelar una compra | Solo |

- Salen de `pedidos@munaypiezas.com.ar` con Resend, hasta 100 por día gratis. Muestran el WhatsApp y el Gmail de Munay.
- Zipnova manda los suyos aparte. Los de "creado" y "despachado" repiten los nuestros: conviene apagarlos.
  Dejar "llegó al punto de retiro" y "cambió la fecha", que solo los sabe Zipnova.

### 8. Página del pedido

Cada compra tiene un link privado, que va en los emails. Muestra el recorrido (pago, preparado, en camino,
entregado), el detalle y el botón de seguimiento de Zipnova. No muestra dirección, teléfono ni email. Los pasos
intermedios del correo, como "llegó a la sucursal", se ven en el seguimiento de Zipnova.

### 9. Arrepentimiento y términos

- El pie de la web tiene el **Botón de arrepentimiento** y los **Términos de compra**. Aparecen solo con la compra encendida.
- Se pide el número de pedido y el email, sin registrarse. Da un código de gestión (ARR-…) en el momento y por email.
- El pedido queda señalado en el panel. **No devuelve la plata solo:** hay que coordinar la devolución, devolver
  el pago en Mercado Pago (la venta se anula sola).
- La ley da 10 días corridos desde que se recibe la pieza, y el envío de vuelta lo paga Munay. El sistema no
  controla el plazo: lo revisa Munay.
- Normas: [Disposición 954/2025](https://www.boletinoficial.gob.ar/detalleAviso/primera/330827/20250904) (reemplazó
  a la Resolución 424/2020), [Ley 24.240](https://servicios.infoleg.gob.ar/infolegInternet/anexos/0-4999/638/texact.htm),
  art. 34, y [Resolución 270/2020](https://www.argentina.gob.ar/normativa/nacional/norma-341933/texto), datos de quien vende.

## Con qué funciona

| Pieza | Para qué |
|---|---|
| La web (GitHub Pages) | Lo que se ve: carrito, formulario, página del pedido y panel |
| Supabase | Productos, stock, pedidos, ventas y la función `pagos`, que guarda las claves |
| Mercado Pago | Cobrar |
| Zipnova | Cotizar y crear envíos con Correo Argentino |
| Resend | Mandar los emails |
| Cloudflare | El dominio y la web de dev |

| Web | Datos | Pago y envío |
|---|---|---|
| munaypiezas.com.ar | Reales | La compra no está encendida |
| tanda-2.munay-web.pages.dev (dev) | De ejemplo | Simulados ("Calle 123") |
| localhost:5173 | Proyecto de pruebas | Tarjetas de prueba; **Zipnova es real y descuenta saldo** |

## Qué está probado

| Parte | Estado |
|---|---|
| Compra con tarjeta de prueba, aviso de Mercado Pago y cuotas | Probado |
| Cotización y sucursales reales de Correo Argentino | Probado |
| Email "Recibimos tu compra" | Probado |
| Email "Nueva venta" a Munay | Probado |
| Emails "Listo para retirar" y "Entregado" | Probado |
| Email "En camino" | Falta probar |
| Corregir datos con el lápiz | Probado |
| Crear envío, etiqueta y avance automático con Zipnova | Falta probar: solo con respuestas simuladas |
| Pago rechazado y nuevo intento con otra tarjeta, en el mismo pedido | Probado |
| Devolución sin despachar: venta y stock solos | Probado |
| Devolución ya despachada: "La pieza volvió" | Probado en una base local |
| Devolución: email a Munay | Probado |
| Botón de arrepentimiento: código, aviso en el panel y los dos emails | Probado |

## Qué falta para vender

**1. Terminar las pruebas:** las que figuran arriba como pendientes.

**2. Decidir**

- [x] Cuotas: cuántas, y si se ofrecen sin interés.
- [x] Plazo de acreditación en Mercado Pago, que define la comisión.
- [ ] Si el seguro de Zipnova cubre bijouterie y hasta qué monto.
- [ ] Si Zipnova devuelve el saldo al anular un envío, y qué pasa si el correo mide o pesa distinto.
- [ ] Facturación de las ventas online, con quien lleve la contabilidad.

**3. Preparar la web**

- [x] Términos de compra y botón de arrepentimiento.
- [x] Aprobar los textos.
- [ ] Completar los datos de quien vende (`titular` en `src/config.js`).
- [x] Unidades cargadas en todos los productos que se vendan online.
- [x] Registro DMARC en Cloudflare, para que los emails no caigan en spam.

**4. Encender en producción:** paso a paso en [ENCENDER-PRODUCCION.md](ENCENDER-PRODUCCION.md).

- [x] Ejecutar las migraciones 13, 14 y 15 en el proyecto real.
- [ ] Crear ahí la función `pagos` y cargar los secretos, con las claves reales de Mercado Pago.
- [ ] Configurar los avisos de Mercado Pago y de Zipnova con la dirección del proyecto real.
- [ ] Publicar la web con la compra encendida (`VITE_PAGOS_ONLINE=si`).
- [ ] Hacer una compra real chica y su devolución.

**Más adelante:** recibir emails en el dominio (Cloudflare Email Routing), Andreani con precios automáticos,
registrar comisiones y costo de envío como gastos (fase 6 del [plan](PLAN-CRECIMIENTO.md)).
