-- =============================================================================
-- MUNAY · Migración 06: los links de una categoría siguen funcionando después
-- de renombrarla
-- -----------------------------------------------------------------------------
-- Al renombrar "Collares" a "Collares de plata", su dirección pasa de
-- #/productos/collares a #/productos/collares-de-plata. La base guarda la
-- dirección vieja y la web redirige los links ya compartidos a la nueva.
--
-- Supabase → SQL Editor → pegar este archivo → Run. Ejecutar DESPUÉS de la 05.
-- Se puede ejecutar más de una vez sin problema.
-- =============================================================================

alter table public.categorias
  add column if not exists slugs_anteriores text[] not null default '{}';

-- Antes de cada cambio de slug, el viejo pasa a la lista (sin repetir, y sin el
-- nuevo, por si se vuelve a un nombre anterior).
create or replace function public.recordar_slug_anterior()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.slug is distinct from old.slug then
    new.slugs_anteriores := array_append(
      array_remove(array_remove(old.slugs_anteriores, old.slug), new.slug),
      old.slug
    );
  end if;
  return new;
end;
$$;

drop trigger if exists recordar_slug_anterior on public.categorias;
create trigger recordar_slug_anterior
  before update of slug on public.categorias
  for each row execute function public.recordar_slug_anterior();

insert into public.migraciones (numero, archivo)
values (6, '06-enlaces-de-categorias-renombradas.sql')
on conflict (numero) do nothing;
