-- =============================================================================
-- MUNAY · Migración 03: color de letra de cada diapositiva de la portada
-- -----------------------------------------------------------------------------
-- Supabase → SQL Editor → pegar este archivo → Run. Se puede ejecutar más de
-- una vez sin problema. (También en proyectos nuevos, después de esquema.sql.)
-- =============================================================================

-- Color (#rrggbb) del título y subtítulo. NULL = el beige de marca.
alter table public.portada
  add column if not exists color_texto text
  check (color_texto is null or color_texto ~ '^#[0-9a-fA-F]{6}$');
