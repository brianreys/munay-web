-- =============================================================================
-- MUNAY · Migración 07: color de cada variante y encuadre editable de la portada
-- -----------------------------------------------------------------------------
-- 1. Color por variante (ej: las gorras): en la web se elige con muestras de
--    color en vez de botones con texto.
-- 2. Portada: se guarda la foto original y cómo se encuadró, para poder
--    volver a moverla o hacer zoom sin subirla de nuevo.
--
-- Supabase → SQL Editor → pegar este archivo → Run. Ejecutar DESPUÉS de la 06.
-- Se puede ejecutar más de una vez sin problema.
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 1. Color de cada variante (#rrggbb, o vacío = sin color)
-- -----------------------------------------------------------------------------
alter table public.variantes add column if not exists color text;

alter table public.variantes drop constraint if exists variantes_color_valido;
alter table public.variantes add constraint variantes_color_valido
  check (color is null or color ~ '^#[0-9a-f]{6}$');

-- Guardar producto (de la migración 05), ahora también con el color.
create or replace function public.guardar_producto(p_producto jsonb, p_version timestamptz default null)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_id uuid := (p_producto ->> 'id')::uuid;
  v_actual timestamptz;
  v_existe boolean;
  v_rutas text[];
begin
  if not public.es_admin() then
    raise exception 'Tu cuenta no tiene permiso para guardar productos.' using errcode = '42501';
  end if;

  select actualizado_en into v_actual from public.productos where id = v_id for update;
  v_existe := found;
  if p_version is not null and not v_existe then
    raise exception 'Este producto se eliminó desde otro dispositivo.' using errcode = 'MUN01';
  end if;
  if v_existe and p_version is not null and v_actual <> p_version then
    raise exception 'Este producto se modificó desde otro dispositivo (o se registró una venta) mientras lo editabas.'
      using errcode = 'MUN01';
  end if;

  -- Producto
  insert into public.productos (id, slug, nombre, descripcion, etiqueta_variante, estado, destacado, orden)
  values (
    v_id,
    p_producto ->> 'slug',
    p_producto ->> 'nombre',
    coalesce(p_producto ->> 'descripcion', ''),
    coalesce(p_producto ->> 'etiqueta_variante', 'Opciones'),
    coalesce(p_producto ->> 'estado', 'oculto'),
    coalesce((p_producto ->> 'destacado')::boolean, false),
    coalesce((p_producto ->> 'orden')::integer, 0)
  )
  on conflict (id) do update set
    slug = excluded.slug,
    nombre = excluded.nombre,
    descripcion = excluded.descripcion,
    etiqueta_variante = excluded.etiqueta_variante,
    estado = excluded.estado,
    destacado = excluded.destacado,
    orden = excluded.orden;

  -- Variantes: se borran las quitadas y se guardan las actuales, en orden.
  delete from public.variantes
  where producto_id = v_id
    and id not in (select (x ->> 'id')::uuid from jsonb_array_elements(p_producto -> 'variantes') x);

  insert into public.variantes (id, producto_id, nombre, precio, en_stock, cantidad, visible, orden, color)
  select
    (x ->> 'id')::uuid, v_id, x ->> 'nombre', (x ->> 'precio')::numeric,
    coalesce((x ->> 'en_stock')::boolean, true), (x ->> 'cantidad')::integer,
    coalesce((x ->> 'visible')::boolean, true), (n - 1)::integer,
    lower(nullif(x ->> 'color', ''))
  from jsonb_array_elements(p_producto -> 'variantes') with ordinality as t(x, n)
  on conflict (id) do update set
    nombre = excluded.nombre,
    precio = excluded.precio,
    en_stock = excluded.en_stock,
    cantidad = excluded.cantidad,
    visible = excluded.visible,
    orden = excluded.orden,
    color = excluded.color;

  -- Archivos que dejan de usarse: fotos quitadas, o reemplazadas por otra.
  select coalesce(array_agg(ruta), '{}') into v_rutas
  from (
    select unnest(array[f.ruta, f.ruta_mini]) as ruta
    from public.fotos f
    where f.producto_id = v_id
      and f.id not in (select (x ->> 'id')::uuid from jsonb_array_elements(p_producto -> 'fotos') x)
    union all
    select f.ruta from public.fotos f
    join jsonb_array_elements(p_producto -> 'fotos') x on (x ->> 'id')::uuid = f.id
    where f.ruta is distinct from x ->> 'ruta'
    union all
    select f.ruta_mini from public.fotos f
    join jsonb_array_elements(p_producto -> 'fotos') x on (x ->> 'id')::uuid = f.id
    where f.ruta_mini is distinct from x ->> 'ruta_mini'
  ) s
  where ruta is not null;

  -- Fotos
  delete from public.fotos
  where producto_id = v_id
    and id not in (select (x ->> 'id')::uuid from jsonb_array_elements(p_producto -> 'fotos') x);

  insert into public.fotos (id, producto_id, variante_id, ruta, ruta_mini, alt, orden)
  select
    (x ->> 'id')::uuid, v_id, nullif(x ->> 'variante_id', '')::uuid,
    x ->> 'ruta', x ->> 'ruta_mini', coalesce(x ->> 'alt', ''), (n - 1)::integer
  from jsonb_array_elements(p_producto -> 'fotos') with ordinality as t(x, n)
  on conflict (id) do update set
    variante_id = excluded.variante_id,
    ruta = excluded.ruta,
    ruta_mini = excluded.ruta_mini,
    alt = excluded.alt,
    orden = excluded.orden;

  -- Categorías de cada foto: se reemplazan por las actuales.
  delete from public.foto_categorias
  where foto_id in (select id from public.fotos where producto_id = v_id);

  insert into public.foto_categorias (foto_id, categoria_id)
  select (x ->> 'id')::uuid, c
  from jsonb_array_elements(p_producto -> 'fotos') x,
       jsonb_array_elements_text(coalesce(x -> 'categorias', '[]'::jsonb)) c
  on conflict do nothing;

  select actualizado_en into v_actual from public.productos where id = v_id;
  return jsonb_build_object('actualizado_en', v_actual, 'rutas_sin_uso', to_jsonb(v_rutas));
end;
$$;

revoke execute on function public.guardar_producto(jsonb, timestamptz) from public, anon;
grant execute on function public.guardar_producto(jsonb, timestamptz) to authenticated;


-- -----------------------------------------------------------------------------
-- 2. Portada: foto original y encuadre de cada versión
--    encuadre = { "escritorio": { "x": 0.5, "y": 0.5, "zoom": 1 }, "movil": {…} }
--    (x e y: punto de la foto original que queda en el centro, de 0 a 1)
-- -----------------------------------------------------------------------------
alter table public.portada add column if not exists ruta_original text;
alter table public.portada add column if not exists ruta_original_movil text;
alter table public.portada add column if not exists encuadre jsonb;


insert into public.migraciones (numero, archivo)
values (7, '07-color-de-variantes-y-encuadre-de-portada.sql')
on conflict (numero) do nothing;
