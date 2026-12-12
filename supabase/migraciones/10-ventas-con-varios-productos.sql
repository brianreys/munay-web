-- =============================================================================
-- MUNAY · Migración 10: varios productos en una misma venta
-- -----------------------------------------------------------------------------
-- Una venta puede llevar varios productos (ej: un collar y unos aros para la
-- misma clienta). Cada producto sigue siendo una fila de `ventas`, y las que
-- se cargaron juntas comparten el mismo `grupo`. Las ventas de antes quedan
-- como estaban (cada una es una venta de un solo producto).
--
-- `registrar_venta_varios` guarda todos los productos en un solo paso: si a
-- alguno no le alcanza el stock, no se guarda ninguno.
--
-- Supabase → SQL Editor → pegar este archivo → Run. Ejecutar DESPUÉS de la 09.
-- Se puede ejecutar más de una vez sin problema.
-- =============================================================================

alter table public.ventas add column if not exists grupo uuid;
create index if not exists ventas_grupo_idx on public.ventas (grupo);

-- p_items: [{ "variante": "<id>", "cantidad": 2, "precio": 18000 }, …]
create or replace function public.registrar_venta_varios(
  p_items jsonb,
  p_medio_pago text default '',
  p_cliente text default '',
  p_nota text default ''
)
returns setof public.ventas
language plpgsql
set search_path = public
as $$
declare
  item jsonb;
  v public.variantes;
  p public.productos;
  venta public.ventas;
  v_cantidad integer;
  v_grupo uuid := gen_random_uuid();
begin
  if not public.es_admin() then
    raise exception 'Tu cuenta no tiene permiso para registrar ventas.' using errcode = '42501';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Agregá al menos un producto.';
  end if;

  for item in select * from jsonb_array_elements(p_items) loop
    v_cantidad := (item ->> 'cantidad')::integer;
    if v_cantidad is null or v_cantidad <= 0 then
      raise exception 'La cantidad tiene que ser mayor a cero.';
    end if;

    select * into v from public.variantes where id = (item ->> 'variante')::uuid for update;
    if not found then
      raise exception 'Uno de los productos elegidos ya no existe.';
    end if;
    select * into p from public.productos where id = v.producto_id;

    -- El mismo producto en dos renglones: el segundo ve el stock ya descontado.
    if v.cantidad is not null then
      if v.cantidad < v_cantidad then
        raise exception 'No alcanza el stock de %: quedan % unidades.', p.nombre, v.cantidad;
      end if;
      update public.variantes set cantidad = cantidad - v_cantidad where id = v.id;
    end if;

    insert into public.ventas (variante_id, producto_id, producto_nombre, variante_nombre, cantidad,
                               precio_unitario, nota, medio_pago, cliente, grupo)
    values (v.id, p.id, p.nombre, v.nombre, v_cantidad, coalesce((item ->> 'precio')::numeric, v.precio),
            coalesce(p_nota, ''), coalesce(p_medio_pago, ''), coalesce(p_cliente, ''), v_grupo)
    returning * into venta;

    return next venta;
  end loop;
end;
$$;

revoke execute on function public.registrar_venta_varios(jsonb, text, text, text) from public, anon;
grant execute on function public.registrar_venta_varios(jsonb, text, text, text) to authenticated;


insert into public.migraciones (numero, archivo) values (10, '10-ventas-con-varios-productos.sql') on conflict (numero) do nothing;
