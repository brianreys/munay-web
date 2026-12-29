-- =============================================================================
-- MUNAY · Migración 14: seguimiento de los pedidos y avisos por email
-- -----------------------------------------------------------------------------
-- Para la pestaña Pedidos del panel: cambiar el estado (preparado, enviado,
-- entregado), guardar el seguimiento del correo y anotar qué emails salieron.
--
-- Supabase → SQL Editor → pegar este archivo → Run. Ejecutar DESPUÉS de la 13.
-- Se puede ejecutar más de una vez sin problema.
-- =============================================================================

alter table public.pedidos add column if not exists seguimiento text not null default '';
alter table public.pedidos add column if not exists preparado_en timestamptz;
alter table public.pedidos add column if not exists enviado_en timestamptz;
alter table public.pedidos add column if not exists entregado_en timestamptz;


-- 1. Emails enviados ---------------------------------------------------------------
-- Una fila por pedido y tipo de aviso: así un aviso repetido de Mercado Pago no
-- manda dos veces el mismo email.
create table if not exists public.pedido_avisos (
  pedido_id   uuid not null references public.pedidos (id) on delete cascade,
  tipo        text not null,
  creado_en   timestamptz not null default now(),
  primary key (pedido_id, tipo)
);

alter table public.pedido_avisos enable row level security;
drop policy if exists "admins leen" on public.pedido_avisos;
create policy "admins leen" on public.pedido_avisos for select to authenticated using (public.es_admin());
revoke all on public.pedido_avisos from anon, authenticated;
grant select on public.pedido_avisos to authenticated;
grant select, insert, delete on public.pedido_avisos to service_role;


-- 2. Cambiar el estado desde el panel --------------------------------------------------
-- Solo pedidos ya pagados. No toca el stock ni las ventas.
create or replace function public.cambiar_estado_pedido(p_pedido uuid, p_estado text, p_seguimiento text default null)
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
  if p_estado is null or p_estado not in ('pagado', 'preparado', 'enviado', 'entregado') then
    raise exception 'Ese estado no existe.' using errcode = 'P0001';
  end if;
  select * into ped from public.pedidos where id = p_pedido for update;
  if not found then
    raise exception 'El pedido ya no existe.' using errcode = 'P0001';
  end if;
  if ped.pagado_en is null or ped.estado not in ('pagado', 'preparado', 'enviado', 'entregado', 'revisar') then
    raise exception 'El pedido no está pagado.' using errcode = 'P0001';
  end if;

  update public.pedidos set
    estado = p_estado,
    motivo = '',
    seguimiento = coalesce(left(trim(p_seguimiento), 300), seguimiento),
    preparado_en = case when p_estado = 'preparado' then coalesce(preparado_en, now()) when p_estado = 'pagado' then null else preparado_en end,
    enviado_en = case when p_estado = 'enviado' then coalesce(enviado_en, now()) when p_estado in ('pagado', 'preparado') then null else enviado_en end,
    entregado_en = case when p_estado = 'entregado' then coalesce(entregado_en, now()) else null end
  where id = ped.id;
end;
$$;

revoke execute on function public.cambiar_estado_pedido(uuid, text, text) from public, anon;
grant execute on function public.cambiar_estado_pedido(uuid, text, text) to authenticated;


insert into public.migraciones (numero, archivo) values (14, '14-seguimiento-de-pedidos.sql') on conflict (numero) do nothing;
