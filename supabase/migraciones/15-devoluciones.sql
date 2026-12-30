-- =============================================================================
-- MUNAY · Migración 15: devoluciones de pedidos online
-- -----------------------------------------------------------------------------
-- Cuando Mercado Pago informa que se devolvió TODO el pago, el pedido pasa a
-- "devuelto" y su venta se anula sola. Las piezas:
--   · sin despachar      → vuelven solas al stock
--   · ya despachado      → esperan a que se toque «La pieza volvió» en el panel
-- Las devoluciones parciales y los reclamos siguen pasando a "revisar".
--
-- Supabase → SQL Editor → pegar este archivo → Run. Ejecutar DESPUÉS de la 14.
-- Se puede ejecutar más de una vez sin problema.
-- =============================================================================

alter table public.pedidos drop constraint if exists pedidos_estado_check;
alter table public.pedidos add constraint pedidos_estado_check
  check (estado in ('pendiente', 'pagado', 'preparado', 'enviado', 'entregado',
                    'vencido', 'cancelado', 'revisar', 'devuelto'));

alter table public.pedidos add column if not exists devuelto_en timestamptz;
-- Unidades que todavía no volvieron: [{ "variante": "<id>", "cantidad": 1 }, …]. null = ninguna
alter table public.pedidos add column if not exists por_volver jsonb;


-- 1. Se devolvió todo el pago ----------------------------------------------------------
-- Puede llamarse varias veces (los avisos se repiten): solo la primera hace algo.
-- Lo que ya se había anulado a mano en Ventas no se toca: esas unidades ya volvieron.
-- p_despachado: lo que sabe la función `pagos` por el estado del envío en Zipnova.
create or replace function public.devolver_pedido(p_pedido uuid, p_despachado boolean default false)
returns void
language plpgsql
set search_path = public
as $$
declare
  ped public.pedidos;
  v_despachado boolean;
  v_unidades jsonb;
begin
  select * into ped from public.pedidos where id = p_pedido for update;
  if not found or ped.estado = 'devuelto' then
    return;
  end if;
  v_despachado := coalesce(p_despachado, false) or ped.enviado_en is not null or ped.entregado_en is not null;

  if ped.venta_grupo is not null then
    -- Las cantidades salen de la venta, por si se editó
    with anuladas as (
      update public.ventas set anulada = true
      where grupo = ped.venta_grupo and not anulada
      returning variante_id, cantidad
    )
    select jsonb_agg(jsonb_build_object('variante', variante_id, 'cantidad', cantidad)) into v_unidades
    from anuladas where variante_id is not null;
  else
    -- Se cobró pero no se llegó a registrar la venta: solo puede haber unidades apartadas
    select jsonb_agg(jsonb_build_object('variante', variante_id, 'cantidad', cantidad)) into v_unidades
    from public.pedido_items where pedido_id = ped.id and descontado and variante_id is not null;
    update public.pedido_items set descontado = false where pedido_id = ped.id;
  end if;

  if v_unidades is not null and not v_despachado then
    perform public.sumar_unidades(v_unidades);
  end if;

  update public.pedidos set
    estado = 'devuelto',
    devuelto_en = now(),
    reservado = false,
    por_volver = case when v_despachado then v_unidades end,
    motivo = case
      when v_unidades is null then 'Se devolvió el pago.'
      when v_despachado then 'Se devolvió el pago y se anuló la venta. Cuando tengas la pieza de vuelta, tocá «La pieza volvió» para sumarla al stock.'
      else 'Se devolvió el pago, se anuló la venta y las piezas volvieron al stock.' end
  where id = ped.id;
end;
$$;

-- Suma al stock una lista de unidades. Las variantes sin unidades contadas no cambian.
create or replace function public.sumar_unidades(p_unidades jsonb)
returns void
language plpgsql
set search_path = public
as $$
declare
  i record;
begin
  -- Siempre en el mismo orden, para no trabarse con una compra simultánea
  for i in
    select (e ->> 'variante')::uuid as variante, sum((e ->> 'cantidad')::integer)::integer as cantidad
    from jsonb_array_elements(p_unidades) e group by 1 order by 1
  loop
    update public.variantes set cantidad = cantidad + i.cantidad where id = i.variante and cantidad is not null;
  end loop;
end;
$$;


-- 2. Desde el panel ----------------------------------------------------------------------
-- Cerrar como devuelto un pedido que quedó «Para revisar».
create or replace function public.cerrar_devolucion(p_pedido uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  ped public.pedidos;
begin
  if not public.es_admin() then
    raise exception 'Tu cuenta no tiene permiso para hacer este cambio.' using errcode = '42501';
  end if;
  select * into ped from public.pedidos where id = p_pedido for update;
  if not found or ped.estado <> 'revisar' then
    raise exception 'El pedido ya no está para revisar.' using errcode = 'P0001';
  end if;
  -- Con un envío vigente en Zipnova no se sabe si ya salió: se confirma con «La pieza volvió»
  perform public.devolver_pedido(ped.id,
    coalesce(ped.envio_opcion -> 'guia' ->> 'estado', 'cancelled') not in ('cancelled', 'expired'));
end;
$$;

-- «La pieza volvió»: suma al stock lo que estaba pendiente, una sola vez.
create or replace function public.recibir_devolucion(p_pedido uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  ped public.pedidos;
begin
  if not public.es_admin() then
    raise exception 'Tu cuenta no tiene permiso para hacer este cambio.' using errcode = '42501';
  end if;
  select * into ped from public.pedidos where id = p_pedido for update;
  if not found or ped.por_volver is null then
    raise exception 'Este pedido no tiene piezas pendientes de volver.' using errcode = 'P0001';
  end if;
  perform public.sumar_unidades(ped.por_volver);
  update public.pedidos set por_volver = null,
    motivo = 'Se devolvió el pago, se anuló la venta y las piezas volvieron al stock.'
  where id = ped.id;
end;
$$;


-- 3. Permisos -----------------------------------------------------------------------------
revoke execute on function public.devolver_pedido(uuid, boolean), public.sumar_unidades(jsonb) from public, anon, authenticated;
grant execute on function public.devolver_pedido(uuid, boolean), public.sumar_unidades(jsonb) to service_role;
grant update (anulada) on public.ventas to service_role; -- la 13 solo le daba leer y agregar
revoke execute on function public.cerrar_devolucion(uuid), public.recibir_devolucion(uuid) from public, anon;
grant execute on function public.cerrar_devolucion(uuid), public.recibir_devolucion(uuid) to authenticated;


insert into public.migraciones (numero, archivo) values (15, '15-devoluciones.sql') on conflict (numero) do nothing;
