-- =============================================================================
-- MUNAY · Migración 16: pedidos en efectivo o por transferencia
-- -----------------------------------------------------------------------------
-- Además de Mercado Pago, en la web se puede elegir transferencia o efectivo
-- (efectivo, solo con retiro en Tandil). El pedido queda "a_cobrar":
--   · las piezas se descuentan del stock y no se liberan solas
--   · la venta se registra con el medio "Cobro pendiente"
-- En el panel, «Cobrar» le pone el medio de pago real, y «Cancelar el pedido»
-- anula la venta y devuelve las piezas al stock.
--
-- Supabase → SQL Editor → pegar este archivo → Run. Ejecutar DESPUÉS de la 15.
-- Se puede ejecutar más de una vez sin problema.
-- =============================================================================

alter table public.pedidos drop constraint if exists pedidos_estado_check;
alter table public.pedidos add constraint pedidos_estado_check
  check (estado in ('pendiente', 'a_cobrar', 'pagado', 'preparado', 'enviado', 'entregado',
                    'vencido', 'cancelado', 'revisar', 'devuelto'));

alter table public.pedidos add column if not exists medio_pago text not null default 'Mercado Pago';


-- 1. La web registra el pedido (lo llama la función `pagos`) ------------------------------
create or replace function public.crear_pedido_a_cobrar(p_items jsonb, p_datos jsonb, p_origen text, p_medio text)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  ped public.pedidos;
  v_email text := lower(trim(coalesce(p_datos ->> 'email', '')));
  v_grupo uuid := gen_random_uuid();
  v_codigo text;
begin
  if p_medio is null or p_medio not in ('Efectivo', 'Transferencia') then
    raise exception 'Ese medio de pago no existe.' using errcode = 'P0001';
  end if;
  if p_medio = 'Efectivo' and p_datos ->> 'entrega' is distinct from 'retiro' then
    raise exception 'El pago en efectivo es solo para retirar en Tandil.' using errcode = 'P0001';
  end if;

  -- Estas reservas no vencen: que nadie pueda apartar todo el stock
  if (select count(*) from public.pedidos
      where estado = 'a_cobrar' and (email = v_email or (p_origen <> '' and origen = p_origen))) >= 3 then
    raise exception 'Ya tenés varios pedidos sin pagar. Escribinos y los resolvemos.' using errcode = 'P0001';
  end if;

  -- Controla precios y stock, y descuenta las piezas
  v_codigo := public.crear_pedido(p_items, p_datos, p_origen, 20) ->> 'codigo';
  select * into ped from public.pedidos where codigo = v_codigo;

  insert into public.ventas (variante_id, producto_id, producto_nombre, variante_nombre, cantidad,
                             precio_unitario, nota, medio_pago, cliente, grupo)
  select variante_id, producto_id, producto_nombre, variante_nombre, cantidad, precio_unitario,
         'Pedido online #' || ped.numero || ' · ' || p_medio, 'Cobro pendiente', ped.nombre, v_grupo
  from public.pedido_items where pedido_id = ped.id;

  if ped.envio > 0 then
    insert into public.ventas (producto_nombre, cantidad, precio_unitario, nota, medio_pago, cliente, grupo)
    values ('Envío', 1, ped.envio, 'Pedido online #' || ped.numero || ' · ' || p_medio, 'Cobro pendiente', ped.nombre, v_grupo);
  end if;

  update public.pedidos set estado = 'a_cobrar', medio_pago = p_medio, venta_grupo = v_grupo where id = ped.id;
  return public.pedido_completo(ped.codigo);
end;
$$;


-- 2. Desde el panel: se recibió la plata ---------------------------------------------------
-- p_entregado: true = además ya se entregó la pieza (ej: pagó en efectivo al retirar)
create or replace function public.cobrar_pedido(p_pedido uuid, p_medio text, p_entregado boolean default false)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  ped public.pedidos;
  v_medio text := trim(coalesce(p_medio, ''));
begin
  if not public.es_admin() then
    raise exception 'Tu cuenta no tiene permiso para hacer este cambio.' using errcode = '42501';
  end if;
  if v_medio in ('', 'Cobro pendiente') or length(v_medio) > 40 then
    raise exception 'Elegí con qué medio te pagaron.' using errcode = 'P0001';
  end if;
  select * into ped from public.pedidos where id = p_pedido for update;
  if not found or ped.estado <> 'a_cobrar' then
    raise exception 'El pedido ya no está a cobrar.' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.ventas where grupo = ped.venta_grupo and not anulada) then
    raise exception 'La venta de este pedido está anulada en Ventas. Cancelá el pedido.' using errcode = 'P0001';
  end if;

  -- Si ya se le había puesto el medio en Ventas, ese queda
  update public.ventas set medio_pago = v_medio
  where grupo = ped.venta_grupo and not anulada and medio_pago = 'Cobro pendiente';

  update public.pedidos set
    estado = case when p_entregado then 'entregado' else 'pagado' end,
    medio_pago = v_medio,
    motivo = '',
    pagado_en = now(),
    entregado_en = case when p_entregado then now() end
  where id = ped.id;
end;
$$;

-- No se concretó: se anula la venta y las piezas vuelven al stock.
create or replace function public.cancelar_pedido(p_pedido uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  ped public.pedidos;
  v_unidades jsonb;
begin
  if not public.es_admin() then
    raise exception 'Tu cuenta no tiene permiso para hacer este cambio.' using errcode = '42501';
  end if;
  select * into ped from public.pedidos where id = p_pedido for update;
  if not found or ped.estado <> 'a_cobrar' then
    raise exception 'El pedido ya no está a cobrar.' using errcode = 'P0001';
  end if;

  -- Lo que ya se había anulado a mano en Ventas no se toca: esas unidades ya volvieron
  with anuladas as (
    update public.ventas set anulada = true
    where grupo = ped.venta_grupo and not anulada
    returning variante_id, cantidad
  )
  select jsonb_agg(jsonb_build_object('variante', variante_id, 'cantidad', cantidad)) into v_unidades
  from anuladas where variante_id is not null;
  if v_unidades is not null then
    perform public.sumar_unidades(v_unidades);
  end if;

  update public.pedidos set estado = 'cancelado', reservado = false,
    motivo = 'Se canceló sin cobrarlo: la venta quedó anulada y las piezas volvieron al stock.'
  where id = ped.id;
end;
$$;

-- Devoluciones: las de Mercado Pago se registran solas. Las cobradas por otro
-- medio se cierran desde el panel en cualquier momento.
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
  if not found or not (ped.estado = 'revisar'
      or (ped.mp_orden is null and ped.estado in ('pagado', 'preparado', 'enviado', 'entregado'))) then
    raise exception 'Este pedido no se puede cerrar como devuelto.' using errcode = 'P0001';
  end if;
  -- Con un envío vigente en Zipnova no se sabe si ya salió: se confirma con «La pieza volvió»
  perform public.devolver_pedido(ped.id,
    coalesce(ped.envio_opcion -> 'guia' ->> 'estado', 'cancelled') not in ('cancelled', 'expired'));
end;
$$;


-- 3. Permisos --------------------------------------------------------------------------------
revoke execute on function public.crear_pedido_a_cobrar(jsonb, jsonb, text, text) from public, anon, authenticated;
grant execute on function public.crear_pedido_a_cobrar(jsonb, jsonb, text, text) to service_role;
revoke execute on function public.cobrar_pedido(uuid, text, boolean), public.cancelar_pedido(uuid), public.cerrar_devolucion(uuid) from public, anon;
grant execute on function public.cobrar_pedido(uuid, text, boolean), public.cancelar_pedido(uuid), public.cerrar_devolucion(uuid) to authenticated;


insert into public.migraciones (numero, archivo) values (16, '16-pedidos-a-cobrar.sql') on conflict (numero) do nothing;
