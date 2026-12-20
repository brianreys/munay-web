-- =============================================================================
-- MUNAY · Migración 12: mover dinero entre medios de pago
-- -----------------------------------------------------------------------------
-- Para llevar el control de dónde está la plata: ej. una venta cobrada en
-- efectivo cuyo dinero después se deposita en Mercado Pago. Cada movimiento
-- guarda de dónde sale, a dónde va, el monto, la fecha y una nota. No cambia
-- las ventas: solo ajusta los saldos por medio de pago en el panel.
--
-- Supabase → SQL Editor → pegar este archivo → Run. Ejecutar DESPUÉS de la 11.
-- Se puede ejecutar más de una vez sin problema.
-- =============================================================================

create table if not exists public.movimientos_caja (
  id          uuid primary key default gen_random_uuid(),
  desde       text not null,
  hacia       text not null,
  monto       numeric(12, 2) not null check (monto > 0),
  nota        text not null default '',
  creado_en   timestamptz not null default now(),
  creado_por  uuid default auth.uid() references auth.users (id) on delete set null,
  check (desde <> hacia)
);

create index if not exists movimientos_caja_creado_en_idx on public.movimientos_caja (creado_en desc);

alter table public.movimientos_caja enable row level security;

-- Solo las administradoras (la web pública no los lee).
drop policy if exists "admins gestionan" on public.movimientos_caja;
create policy "admins gestionan" on public.movimientos_caja
  for all to authenticated using (public.es_admin()) with check (public.es_admin());

grant select, insert, update, delete on public.movimientos_caja to authenticated;


insert into public.migraciones (numero, archivo) values (12, '12-movimientos-entre-medios.sql') on conflict (numero) do nothing;
