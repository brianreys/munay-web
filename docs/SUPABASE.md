# Configurar Supabase

Tiempo estimado: 15 minutos. Se hace una sola vez.

## 1. Crear el proyecto

1. Crear una cuenta en <https://supabase.com> (gratis).
2. **New project**: nombre `munay` y región **South America (São Paulo)**, la más cercana. Guardar la contraseña de la base en un lugar seguro.

## 2. Crear las tablas

1. Menú **SQL Editor** → **New query**.
2. Pegar el contenido de [`supabase/esquema.sql`](../supabase/esquema.sql) → **Run**.
3. Nueva consulta con [`supabase/semilla.sql`](../supabase/semilla.sql) → **Run**.

> `esquema.sql` se ejecuta **una sola vez**. Si se corre de nuevo, falla con "already exists", y eso no rompe nada.

Para verificar, abrir **Table Editor**: deberían aparecer las tablas y, en `categorias`, Collares, Pulseras, Dijes, Gorras y Soga.

## 3. Crear las 2 usuarias administradoras

1. **Authentication → Sign In / Providers**: desactivar **"Allow new users to sign up"**. Así nadie más puede registrarse.
2. **Authentication → Users → Add user → Create new user**: cargar email y contraseña de cada administradora (2 veces).
3. Copiar el **UID** de cada usuaria y ejecutar en el SQL Editor lo siguiente. Las de Munay ya están en [`supabase/administradores.sql`](../supabase/administradores.sql).

```sql
insert into public.administradores (user_id, nombre) values
  ('UID-DE-LA-PRIMERA', 'Nombre 1'),
  ('UID-DE-LA-SEGUNDA', 'Nombre 2');
```

Solo las usuarias de esta tabla pueden crear, editar o borrar datos y fotos.

## 4. Conectar la web

1. **Project Settings → Data API**: copiar la **Project URL**. Luego, en **Project Settings → API Keys**, copiar la clave pública: la **publishable key** (`sb_publishable_...`) o, en la pestaña de claves *legacy*, la **anon public key** (`eyJ...`). Cualquiera de las dos funciona.
2. En la carpeta `munay-web`, copiar `.env.example` como `.env.local` y completar:

```
VITE_SUPABASE_URL=https://xxxx.supabase.co
VITE_SUPABASE_ANON_KEY=eyJhbGciOi...
```

3. Reiniciar `npm run dev`. La web ahora lee de Supabase y, mientras no se carguen productos, el catálogo aparece vacío.

> La clave pública (publishable / anon) es pública por diseño: la protección la dan las políticas RLS del esquema. **Nunca** usar la clave secreta (`sb_secret_...` o `service_role`) en la web.

## 5. Cargar productos

Entrá a `/admin.html` con una de las cuentas creadas y seguí la [guía del panel](GUIA-ADMIN.md).

> Los productos de la demo no se copian a Supabase: el catálogo real se carga desde cero en el panel. El carrusel de inicio se edita desde la pestaña **Portada** del panel. Mientras no haya diapositivas activas, la web muestra las 3 de `src/datos/portada-predeterminada.js`.

## 6. Migraciones (actualizaciones de la base)

Cuando la web suma funciones que necesitan cambios en la base, el cambio se agrega como un archivo en [`supabase/migraciones/`](../supabase/migraciones/). Los proyectos creados **antes** de ese cambio tienen que ejecutarlo una vez: **SQL Editor → New query → pegar el archivo → Run**. En un proyecto **nuevo** se ejecutan después de `esquema.sql` y `semilla.sql`, en orden. Todos se pueden repetir sin problema.

| Archivo | Qué agrega |
| --- | --- |
| `01-portada-movil-y-colores.sql` | Foto vertical para celular en la portada y la tabla `ajustes` (colores) |
| `02-stock-y-ventas.sql` | Cantidad de unidades por variante, tabla `ventas` y las funciones que registran y anulan ventas |
| `03-color-letra-portada.sql` | Color de letra de cada diapositiva de la portada |
| `04-estilo-portada.sql` | Fondo del botón y sombra o borde de la letra en cada diapositiva |
| `05-historial-precios-y-guardado-seguro.sql` | Guardado de productos "todo o nada" con aviso si otra persona lo cambió, historial de cambios, precios en lote, medio de pago y cliente en ventas, miniaturas de fotos, ajustes en formato JSON, reglas de acceso más rápidas y el registro de migraciones |
| `06-enlaces-de-categorias-renombradas.sql` | Al renombrar una categoría, guarda su dirección anterior para que los links ya compartidos sigan funcionando |
| `07-color-de-variantes-y-encuadre-de-portada.sql` | Color de cada variante (ej: gorras) y foto original + encuadre de cada portada, para poder reencuadrarla sin volver a subirla |
| `08-id-de-producto-y-precio-exacto.sql` | Número de ID de cada producto (se asigna solo y no se reutiliza) y "precio exacto" en precios en lote |
| `09-numero-de-variante.sql` | Número corto de cada variante (se asigna solo) para que el enlace lleve al color o modelo exacto |
| `10-ventas-con-varios-productos.sql` | Varios productos en una misma venta (se guardan juntos: si a uno no le alcanza el stock, no se guarda ninguno) |
| `11-editar-ventas.sql` | Editar ventas ya cargadas (fecha, medio de pago, cliente, nota, y nombre, cantidad y precio de cada producto; el stock se ajusta por la diferencia) |
| `12-movimientos-entre-medios.sql` | Mover dinero entre medios de pago (ej: efectivo depositado en Mercado Pago), para ver el saldo de cada uno |
| `13-pedidos-online.sql` | Pedidos pagados online con Mercado Pago: reserva de unidades y registro de la venta (ver [CHECKOUT-Y-ENVIOS.md](CHECKOUT-Y-ENVIOS.md)) |
| `14-seguimiento-de-pedidos.sql` | Estados del pedido desde el panel (preparado, enviado, entregado), seguimiento del correo y registro de emails enviados |
| `15-devoluciones.sql` | Pedido devuelto: anula la venta y devuelve las piezas al stock |

Desde la 05, cada migración queda anotada en la tabla `migraciones`. El panel la compara con la lista de archivos que necesita y, si falta alguna, muestra arriba un aviso con los nombres de los archivos a ejecutar.

> **Ejecutá cada migración nueva antes de hacer `git push`** de la versión que la usa. Con la 05: si la web nueva se publica antes, el panel muestra el aviso y guardar productos falla hasta ejecutarla (la web pública sigue funcionando).

## 7. Recuperar la contraseña

En el login del panel está **¿Olvidaste tu contraseña?**: Supabase manda un email con un link que vuelve al panel para elegir una nueva. Configuración (una sola vez):

1. **Authentication → URL Configuration → Redirect URLs → Add URL**, una por cada dirección del panel:
   - `https://brianreys.github.io/munay-web/admin.html` (y la del dominio propio cuando lo tengas)
   - `http://localhost:5173/admin.html` (para probar en la computadora)
2. **Site URL**: la dirección de la web (ej: `https://brianreys.github.io/munay-web/`).

> El servidor de emails incluido en Supabase es de prueba: manda pocos emails por hora y puede mandarlos solo a las direcciones del equipo del proyecto. Si a una administradora no le llega, agregá un proveedor propio en **Authentication → Emails → SMTP Settings** (por ejemplo Resend o Brevo, ambos con plan gratuito).

## 8. Mantener el proyecto activo

Los proyectos gratuitos se pausan tras 7 días sin consultas. La tarea [`mantener-activo.yml`](../.github/workflows/mantener-activo.yml) de GitHub hace una consulta mínima cada 3 días, así no pasa aunque nadie visite la web. No necesita configuración.

> GitHub desactiva las tareas programadas de un repositorio que pasa **60 días sin cambios** (avisa por email antes). Si pasa, se reactiva en **Actions → Mantener activo Supabase → Enable workflow**.

## 9. Copias de seguridad

El plan gratuito no guarda copias que se puedan descargar. La tarea [`copia-de-seguridad.yml`](../.github/workflows/copia-de-seguridad.yml) hace una copia **cifrada** de la base todos los lunes y la guarda 90 días en GitHub (**Actions → Copia de seguridad → la ejecución → Artifacts**). Las fotos no entran: siguen en Storage.

Para activarla, en GitHub → **Settings → Secrets and variables → Actions → New repository secret**:

| Nombre | Valor |
| --- | --- |
| `SUPABASE_DB_URL` | Supabase → **Connect** → **Session pooler** → copiá la cadena `postgresql://…` y reemplazá `[YOUR-PASSWORD]` por la contraseña de la base (si no la recordás: **Database → Settings → Reset database password**). |
| `BACKUP_CLAVE` | Una contraseña larga inventada. **Guardala**: sin ella la copia no se puede abrir. |

Para probarla sin esperar al lunes: **Actions → Copia de seguridad → Run workflow**.

**Restaurar** (en una computadora con PostgreSQL instalado):

```powershell
gpg --output munay.dump --decrypt munay-2026-11-30.dump.gpg
pg_restore --clean --if-exists --no-owner -d "postgresql://…" munay.dump
```

Conviene restaurar primero en un proyecto de Supabase nuevo, para revisar antes de pisar el real.

## Límites del plan gratuito (para tener en cuenta)

- 500 MB de base de datos y 1 GB de archivos: alcanza para miles de fotos optimizadas.
- Los proyectos gratuitos **se pausan tras 7 días sin actividad**. La tarea de GitHub del punto 8 lo evita; si igual se pausa, se reactiva desde el dashboard.
