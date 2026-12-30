# Encender la compra online en munaypiezas.com.ar

Pasos en orden, para cuando estén terminadas las pruebas. Hasta el paso 5 la web pública no cambia.
El funcionamiento completo está en [FLUJO-DE-COMPRA.md](FLUJO-DE-COMPRA.md).

## 1. Antes de empezar

- [x] Devolución automática probada en el proyecto de pruebas (venta y stock y email a Munay). El envío real con Zipnova se prueba con la primera venta real.
- [ ] Datos de quien vende en `src/config.js` (`titular`): nombre, CUIT, domicilio y horario de atención.
      La ley pide mostrarlos antes de la compra. Lo que falte no se muestra en Términos de compra, así que hay que acordarse.
- [x] Textos de "Términos de compra" leídos y aprobados. Conviene que los vea alguien que sepa de defensa del consumidor.
- [x] Unidades cargadas en los productos que se vendan online.
- [x] Cuotas y plazo de acreditación elegidos en Mercado Pago.
- [ ] Facturación consultada con quien lleve la contabilidad.
- [x] Saldo en Zipnova.

## 2. Base de datos (proyecto real de Supabase)

- [x] Hacer una copia de seguridad.
- [x] SQL Editor: ejecutar en orden `13-pedidos-online.sql`, `14-seguimiento-de-pedidos.sql` y `15-devoluciones.sql`.

## 3. Función `pagos` (proyecto real)

- [x] Edge Functions: crear `pagos` con el contenido de `supabase/functions/pagos/index.ts`.
- [x] **Desactivar "Verify JWT"**.
- [ ] Secrets:

| Secreto | Valor |
|---|---|
| `MP_ACCESS_TOKEN` | El de **producción** de Mercado Pago |
| `MP_FIRMA_SECRETA` | La del webhook en **modo producción** (paso 4) |
| `ORIGENES` | `https://munaypiezas.com.ar` |
| `MP_CUOTAS` | Opcional: máximo de cuotas |
| `ZIPNOVA_TOKEN`, `ZIPNOVA_SECRET`, `ZIPNOVA_CUENTA`, `ZIPNOVA_ORIGEN` | Los mismos que en pruebas |
| `RESEND_API_KEY` | Una clave nueva de Resend |
| `EMAIL_REMITENTE` | `Pedidos Munay <pedidos@munaypiezas.com.ar>` |
| `EMAIL_AVISOS` | `munaypiezas@gmail.com` |

## 4. Avisos automáticos

En las dos direcciones, `<proyecto>` es el del proyecto real.

- [ ] Mercado Pago → Webhooks → **modo producción**: `https://<proyecto>.supabase.co/functions/v1/pagos/aviso`,
      evento "Order (Mercado Pago)".
- [ ] Zipnova → webhook con tópico `status`: `https://<proyecto>.supabase.co/functions/v1/pagos/zipnova`.

## 5. Publicar la web

- [ ] Llevar `tanda-2` a `main`, con la compra online y la Info de compra.
- [x] `VITE_PAGOS_ONLINE=si` en `.env.production` (ya está en `tanda-2`: se enciende al llevarla a `main`).

## 6. Comprobar con una compra real

- [ ] Comprar una pieza barata, con retiro en Tandil y una cuenta de Mercado Pago distinta de la de Munay.
- [ ] Revisar: los dos emails, el pedido en el panel, la venta y el stock.
- [ ] Usar el botón de arrepentimiento, devolver el pago en Mercado Pago y ver que la venta se anule sola.

## Si algo sale mal

Sacar `VITE_PAGOS_ONLINE` de `.env.production` y publicar: la web vuelve a la consulta por WhatsApp. Los pedidos
ya pagados no se pierden, pero mientras esté apagada no se ve la página del pedido. No borrar la función: la
necesitan los avisos de los pagos en curso.
