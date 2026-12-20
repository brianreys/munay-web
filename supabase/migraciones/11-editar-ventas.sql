-- =============================================================================
-- MUNAY · Migración 11: editar ventas ya cargadas
-- -----------------------------------------------------------------------------
-- Permite corregir una venta desde el panel: fecha, medio de pago, cliente,
-- nota y, en cada producto, el nombre, la cantidad y el precio.
--
-- Si cambia la cantidad de un producto con unidades contadas, el stock se
-- ajusta por la diferencia (ej: de 1 a 3 → se descuentan 2 más; de 3 a 1 →
-- vuelven 2). Si no alcanza el stock, no se guarda nada. Las filas anuladas
-- (dadas de baja) conservan producto, cantidad y precio.
--
-- Supabase → SQL Editor → pegar este archivo → Run. Ejecutar DESPUÉS de la 10.
-- Se puede ejecutar más de una vez sin problema.
-- =============================================================================

-- p_filas: [{ "id": "<id de la fila>", "nombre": "Collar…", "cantidad": 2, "precio": 18000 }, …]
-- p_fecha: null = no se cambia
create or replace function public.editar_venta(
  p_filas jsonb,
  p_medio_pago text,
  p_cliente text,
  p_nota text,
  p_fecha timestamptz default null
)
returns setof public.ventas
language plpgsql
set search_path = public
as $$
declare
  item jsonb;
  venta public.ventas;
  v public.variantes;
  v_cantidad integer;
  v_precio numeric;
  v_nombre text;
  v_diferencia integer;
begin
  if not public.es_admin() then
    raise exception 'Tu cuenta no tiene permiso para editar ventas.' using errcode = '42501';
  end if;
  if p_filas is null or jsonb_typeof(p_filas) <> 'array' or jsonb_array_length(p_filas) = 0 then
    raise exception 'No hay productos para guardar.';
  end if;

  for item in select * from jsonb_array_elements(p_filas) loop
    select * into venta from public.ventas where id = (item ->> 'id')::uuid for update;
    if not found then
      raise exception 'Una de las ventas ya no existe.';
    end if;
    if venta.anulada then
      -- Lo dado de baja conserva producto, cantidad y precio; solo sigue a la venta en los datos comunes
      update public.ventas set
        medio_pago = coalesce(p_medio_pago, ''),
        cliente = coalesce(p_cliente, ''),
        nota = coalesce(p_nota, ''),
        creado_en = coalesce(p_fecha, creado_en)
      where id = venta.id
      returning * into venta;
      return next venta;
      continue;
    end if;

    v_cantidad := coalesce((item ->> 'cantidad')::integer, venta.cantidad);
    v_precio := coalesce((item ->> 'precio')::numeric, venta.precio_unitario);
    v_nombre := coalesce(nullif(trim(item ->> 'nombre'), ''), venta.producto_nombre);
    if v_cantidad <= 0 then
      raise exception 'La cantidad tiene que ser mayor a cero.';
    end if;
    if v_precio < 0 then
      raise exception 'El precio no puede ser negativo.';
    end if;

    -- Stock: solo cambia la diferencia, y solo si la variante cuenta unidades
    v_diferencia := v_cantidad - venta.cantidad;
    if v_diferencia <> 0 and venta.variante_id is not null then
      select * into v from public.variantes where id = venta.variante_id for update;
      if found and v.cantidad is not null then
        if v.cantidad < v_diferencia then
          raise exception 'No alcanza el stock de %: quedan % unidades.', venta.producto_nombre, v.cantidad;
        end if;
        update public.variantes set cantidad = cantidad - v_diferencia where id = v.id;
      end if;
    end if;

    update public.ventas set
      producto_nombre = v_nombre,
      cantidad = v_cantidad,
      precio_unitario = v_precio,
      medio_pago = coalesce(p_medio_pago, ''),
      cliente = coalesce(p_cliente, ''),
      nota = coalesce(p_nota, ''),
      creado_en = coalesce(p_fecha, creado_en)
    where id = venta.id
    returning * into venta;

    return next venta;
  end loop;
end;
$$;

revoke execute on function public.editar_venta(jsonb, text, text, text, timestamptz) from public, anon;
grant execute on function public.editar_venta(jsonb, text, text, text, timestamptz) to authenticated;


insert into public.migraciones (numero, archivo) values (11, '11-editar-ventas.sql') on conflict (numero) do nothing;
