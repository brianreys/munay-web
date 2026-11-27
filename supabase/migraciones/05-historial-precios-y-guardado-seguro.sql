-- =============================================================================
-- MUNAY · Migración 05: guardado seguro, historial de cambios, precios en lote,
-- ventas con medio de pago, miniaturas y registro de migraciones
-- -----------------------------------------------------------------------------
-- Supabase → SQL Editor → pegar este archivo → Run. Se puede ejecutar más de
-- una vez sin problema. Ejecutala ANTES de subir la versión nueva de la web.
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 1. Registro de migraciones: qué archivos de esta carpeta ya se ejecutaron.
--    El panel lo lee y avisa si falta alguno.
-- -----------------------------------------------------------------------------
create table if not exists public.migraciones (
  numero      integer primary key,
  archivo     text not null,
  aplicada_en timestamptz not null default now()
);

alter table public.migraciones enable row level security;
drop policy if exists "admins leen migraciones" on public.migraciones;
create policy "admins leen migraciones" on public.migraciones
  for select to authenticated using ((select public.es_admin()));
grant select on public.migraciones to authenticated;

-- Las migraciones anteriores no se registraban: se detectan por sus cambios.
insert into public.migraciones (numero, archivo)
select 1, '01-portada-movil-y-colores.sql'
where exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'portada' and column_name = 'ruta_movil')
on conflict (numero) do nothing;

insert into public.migraciones (numero, archivo)
select 2, '02-stock-y-ventas.sql'
where exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'ventas')
on conflict (numero) do nothing;

insert into public.migraciones (numero, archivo)
select 3, '03-color-letra-portada.sql'
where exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'portada' and column_name = 'color_texto')
on conflict (numero) do nothing;

insert into public.migraciones (numero, archivo)
select 4, '04-estilo-portada.sql'
where exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'portada' and column_name = 'estilo')
on conflict (numero) do nothing;


-- -----------------------------------------------------------------------------
-- 2. Columnas nuevas
-- -----------------------------------------------------------------------------

-- Miniatura de cada foto (~500 px) para las tarjetas: carga mucho más rápido.
alter table public.fotos add column if not exists ruta_mini text;

-- Ventas: medio de pago y cliente por separado de la nota.
alter table public.ventas add column if not exists medio_pago text not null default '';
alter table public.ventas add column if not exists cliente text not null default '';

-- Ajustes como JSON (la paleta y las secciones son listas). Los colores quedan
-- como texto JSON ("#e4ccbf"). NULL = "automático" (ej: letra del encabezado).
do $$
begin
  if (select data_type from information_schema.columns
      where table_schema = 'public' and table_name = 'ajustes' and column_name = 'valor') = 'text' then
    alter table public.ajustes alter column valor drop not null;
    alter table public.ajustes alter column valor type jsonb using (
      case when valor ~ '^\s*[\[{]' then valor::jsonb else to_jsonb(valor) end
    );
  end if;
end $$;


-- -----------------------------------------------------------------------------
-- 3. Índices para cuando el catálogo crezca
-- -----------------------------------------------------------------------------
create index if not exists productos_estado_idx on public.productos (estado);
create index if not exists fotos_variante_idx on public.fotos (variante_id);
create index if not exists ventas_variante_idx on public.ventas (variante_id);


-- -----------------------------------------------------------------------------
-- 4. Reglas de acceso más rápidas: `(select public.es_admin())` se calcula una
--    vez por consulta en vez de una vez por fila (recomendación de Supabase).
--    Las reglas son las mismas de antes.
-- -----------------------------------------------------------------------------
drop policy if exists "admins leen administradores" on public.administradores;
create policy "admins leen administradores" on public.administradores
  for select to authenticated using ((select public.es_admin()));

do $$
declare
  tabla text;
begin
  foreach tabla in array array['categorias', 'productos', 'variantes', 'fotos', 'foto_categorias', 'portada', 'ajustes', 'ventas']
  loop
    execute format('drop policy if exists "admins gestionan" on public.%I', tabla);
    execute format(
      'create policy "admins gestionan" on public.%I for all to authenticated using ((select public.es_admin())) with check ((select public.es_admin()))',
      tabla
    );
  end loop;
end $$;

drop policy if exists "lectura publica" on public.productos;
create policy "lectura publica" on public.productos
  for select using (estado = 'publicado' or (select public.es_admin()));

drop policy if exists "lectura publica" on public.variantes;
create policy "lectura publica" on public.variantes
  for select using (
    (select public.es_admin()) or (
      visible and exists (
        select 1 from public.productos p
        where p.id = producto_id and p.estado = 'publicado'
      )
    )
  );

drop policy if exists "lectura publica" on public.fotos;
create policy "lectura publica" on public.fotos
  for select using (
    (select public.es_admin()) or exists (
      select 1 from public.productos p
      where p.id = producto_id and p.estado = 'publicado'
    )
  );

drop policy if exists "lectura publica" on public.portada;
create policy "lectura publica" on public.portada
  for select using (activa or (select public.es_admin()));

drop policy if exists "admins listan fotos" on storage.objects;
create policy "admins listan fotos" on storage.objects
  for select to authenticated
  using (bucket_id in ('productos', 'portada') and (select public.es_admin()));

drop policy if exists "admins suben fotos" on storage.objects;
create policy "admins suben fotos" on storage.objects
  for insert to authenticated
  with check (bucket_id in ('productos', 'portada') and (select public.es_admin()));

drop policy if exists "admins editan fotos" on storage.objects;
create policy "admins editan fotos" on storage.objects
  for update to authenticated
  using (bucket_id in ('productos', 'portada') and (select public.es_admin()));

drop policy if exists "admins borran fotos" on storage.objects;
create policy "admins borran fotos" on storage.objects
  for delete to authenticated
  using (bucket_id in ('productos', 'portada') and (select public.es_admin()));


-- -----------------------------------------------------------------------------
-- 5. Cualquier cambio en una variante (venta, stock desde la lista, precios en
--    lote) cuenta como cambio del producto. Así el editor detecta que alguien
--    lo modificó mientras estaba abierto.
-- -----------------------------------------------------------------------------
create or replace function public.tocar_producto()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_producto uuid;
begin
  if tg_op = 'DELETE' then v_producto := old.producto_id; else v_producto := new.producto_id; end if;
  update public.productos set actualizado_en = now() where id = v_producto;
  return null;
end;
$$;

drop trigger if exists variantes_tocan_producto on public.variantes;
create trigger variantes_tocan_producto
  after insert or update or delete on public.variantes
  for each row execute function public.tocar_producto();


-- -----------------------------------------------------------------------------
-- 6. Guardar un producto completo en un solo paso ("todo o nada").
--    Si algo falla, no se guarda nada. Si el producto cambió desde que se abrió
--    el editor (`p_version` distinta de `actualizado_en`), avisa y no pisa nada.
--    Devuelve la versión nueva y los archivos de fotos que quedaron sin uso
--    (el panel los borra de Storage).
-- -----------------------------------------------------------------------------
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

  insert into public.variantes (id, producto_id, nombre, precio, en_stock, cantidad, visible, orden)
  select
    (x ->> 'id')::uuid, v_id, x ->> 'nombre', (x ->> 'precio')::numeric,
    coalesce((x ->> 'en_stock')::boolean, true), (x ->> 'cantidad')::integer,
    coalesce((x ->> 'visible')::boolean, true), (n - 1)::integer
  from jsonb_array_elements(p_producto -> 'variantes') with ordinality as t(x, n)
  on conflict (id) do update set
    nombre = excluded.nombre,
    precio = excluded.precio,
    en_stock = excluded.en_stock,
    cantidad = excluded.cantidad,
    visible = excluded.visible,
    orden = excluded.orden;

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
-- 7. Precios en lote: todos los productos, una categoría (con sus
--    subcategorías) o una subcategoría. Un producto está en una categoría si
--    tiene al menos una foto en ella, igual que en la web.
--    p_tipo: 'porcentaje' (ej: 10 = +10 %, -5 = -5 %) o 'monto' (ej: 500 = +$500).
--    p_redondeo: múltiplo al que se redondea el precio nuevo (1, 10, 50, 100…).
--    Devuelve cuántas variantes cambiaron.
-- -----------------------------------------------------------------------------
create or replace function public.ajustar_precios(
  p_categoria text,
  p_tipo text,
  p_valor numeric,
  p_redondeo numeric default 1
)
returns integer
language plpgsql
set search_path = public
as $$
declare
  v_cantidad integer;
  v_redondeo numeric := case when p_redondeo is null or p_redondeo <= 0 then 1 else p_redondeo end;
begin
  if not public.es_admin() then
    raise exception 'Tu cuenta no tiene permiso para cambiar precios.' using errcode = '42501';
  end if;
  if p_tipo not in ('porcentaje', 'monto') or p_valor is null then
    raise exception 'Ajuste de precio inválido.';
  end if;

  update public.variantes v
  set precio = greatest(0, round(
    (case when p_tipo = 'porcentaje' then v.precio * (1 + p_valor / 100) else v.precio + p_valor end) / v_redondeo
  ) * v_redondeo)
  where p_categoria is null or v.producto_id in (
    select f.producto_id
    from public.fotos f
    join public.foto_categorias fc on fc.foto_id = f.id
    join public.categorias c on c.id = fc.categoria_id
    where c.id = p_categoria or c.padre_id = p_categoria
  );

  get diagnostics v_cantidad = row_count;
  return v_cantidad;
end;
$$;

revoke execute on function public.ajustar_precios(text, text, numeric, numeric) from public, anon;
grant execute on function public.ajustar_precios(text, text, numeric, numeric) to authenticated;


-- -----------------------------------------------------------------------------
-- 8. Registrar venta con medio de pago y cliente (reemplaza la versión de la 02).
-- -----------------------------------------------------------------------------
drop function if exists public.registrar_venta(uuid, integer, numeric, text);

create or replace function public.registrar_venta(
  p_variante uuid,
  p_cantidad integer,
  p_precio numeric default null,
  p_nota text default '',
  p_medio_pago text default '',
  p_cliente text default ''
)
returns public.ventas
language plpgsql
set search_path = public
as $$
declare
  v public.variantes;
  p public.productos;
  venta public.ventas;
begin
  if not public.es_admin() then
    raise exception 'Tu cuenta no tiene permiso para registrar ventas.' using errcode = '42501';
  end if;
  if p_cantidad is null or p_cantidad <= 0 then
    raise exception 'La cantidad tiene que ser mayor a cero.';
  end if;

  select * into v from public.variantes where id = p_variante for update;
  if not found then
    raise exception 'El producto elegido ya no existe.';
  end if;

  if v.cantidad is not null then
    if v.cantidad < p_cantidad then
      raise exception 'No alcanza el stock: quedan % unidades.', v.cantidad;
    end if;
    update public.variantes set cantidad = cantidad - p_cantidad where id = v.id;
  end if;

  select * into p from public.productos where id = v.producto_id;

  insert into public.ventas (variante_id, producto_id, producto_nombre, variante_nombre, cantidad,
                             precio_unitario, nota, medio_pago, cliente)
  values (v.id, p.id, p.nombre, v.nombre, p_cantidad, coalesce(p_precio, v.precio),
          coalesce(p_nota, ''), coalesce(p_medio_pago, ''), coalesce(p_cliente, ''))
  returning * into venta;

  return venta;
end;
$$;

revoke execute on function public.registrar_venta(uuid, integer, numeric, text, text, text) from public, anon;
grant execute on function public.registrar_venta(uuid, integer, numeric, text, text, text) to authenticated;


-- -----------------------------------------------------------------------------
-- 9. Historial de cambios: quién cambió qué y cuándo.
--    Se llena solo (triggers). En un cambio se guardan solo los campos que
--    cambiaron, con su valor anterior y el nuevo.
-- -----------------------------------------------------------------------------
create table if not exists public.registro_cambios (
  id             bigint generated always as identity primary key,
  creado_en      timestamptz not null default now(),
  usuario_id     uuid,
  usuario_nombre text not null default '',
  tabla          text not null,
  registro_id    text,
  accion         text not null check (accion in ('alta', 'cambio', 'baja')),
  contexto       text not null default '',   -- ej: nombre del producto
  antes          jsonb,
  despues        jsonb
);

create index if not exists registro_cambios_fecha_idx on public.registro_cambios (creado_en desc);

alter table public.registro_cambios enable row level security;
drop policy if exists "admins leen historial" on public.registro_cambios;
create policy "admins leen historial" on public.registro_cambios
  for select to authenticated using ((select public.es_admin()));
grant select on public.registro_cambios to authenticated;

create or replace function public.registrar_cambio()
returns trigger
language plpgsql
security definer   -- escribe en el historial aunque nadie tenga permiso de hacerlo a mano
set search_path = public
as $$
declare
  v_antes jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  v_despues jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  v_fila jsonb := coalesce(case when tg_op <> 'DELETE' then to_jsonb(new) end, to_jsonb(old));
  v_cambios jsonb;
  v_contexto text;
begin
  -- Las bajas en cascada (variantes y fotos de un producto eliminado) no se
  -- anotan: alcanza con la baja del producto.
  if tg_op = 'DELETE' and tg_table_name in ('variantes', 'fotos')
     and not exists (select 1 from public.productos where id = (v_fila ->> 'producto_id')::uuid) then
    return null;
  end if;

  if tg_op = 'UPDATE' then
    -- Se ignoran la fecha de actualización y, en ventas, el vínculo con el
    -- producto (se vacía solo cuando el producto se elimina).
    select jsonb_object_agg(key, value) into v_cambios
    from jsonb_each(v_despues)
    where key <> 'actualizado_en'
      and not (tg_table_name = 'ventas' and key in ('producto_id', 'variante_id'))
      and (v_antes -> key) is distinct from value;
    if v_cambios is null then
      return null; -- no cambió nada que importe
    end if;
    select jsonb_object_agg(t.key, v_antes -> t.key) into v_antes from jsonb_object_keys(v_cambios) as t(key);
    v_despues := v_cambios;
  end if;

  v_contexto := case tg_table_name
    when 'productos' then v_fila ->> 'nombre'
    when 'variantes' then coalesce((select nombre from public.productos where id = (v_fila ->> 'producto_id')::uuid) || ' · ', '')
                          || (v_fila ->> 'nombre')
    when 'fotos' then (select nombre from public.productos where id = (v_fila ->> 'producto_id')::uuid)
    when 'categorias' then v_fila ->> 'nombre'
    when 'portada' then nullif(v_fila ->> 'titulo', '')
    when 'ajustes' then v_fila ->> 'clave'
    when 'ventas' then (v_fila ->> 'producto_nombre') || coalesce(' · ' || nullif(v_fila ->> 'variante_nombre', ''), '')
  end;

  insert into public.registro_cambios (usuario_id, usuario_nombre, tabla, registro_id, accion, contexto, antes, despues)
  values (
    auth.uid(),
    coalesce((select nombre from public.administradores where user_id = auth.uid()), ''),
    tg_table_name,
    coalesce(v_fila ->> 'id', v_fila ->> 'clave'),
    case tg_op when 'INSERT' then 'alta' when 'UPDATE' then 'cambio' else 'baja' end,
    coalesce(v_contexto, ''),
    v_antes,
    v_despues
  );
  return null;
end;
$$;

do $$
declare
  tabla text;
begin
  foreach tabla in array array['productos', 'variantes', 'fotos', 'categorias', 'portada', 'ajustes', 'ventas']
  loop
    execute format('drop trigger if exists historial on public.%I', tabla);
    execute format(
      'create trigger historial after insert or update or delete on public.%I for each row execute function public.registrar_cambio()',
      tabla
    );
  end loop;
end $$;


-- -----------------------------------------------------------------------------
-- 10. Esta migración queda registrada.
-- -----------------------------------------------------------------------------
insert into public.migraciones (numero, archivo)
values (5, '05-historial-precios-y-guardado-seguro.sql')
on conflict (numero) do nothing;
