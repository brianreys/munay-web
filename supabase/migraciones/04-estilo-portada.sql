-- =============================================================================
-- MUNAY · Migración 04: estilo del botón y de la letra en la portada
-- -----------------------------------------------------------------------------
-- Supabase → SQL Editor → pegar este archivo → Run. Se puede ejecutar más de
-- una vez sin problema. (También en proyectos nuevos, después de esquema.sql.)
-- =============================================================================

-- Estilo de cada diapositiva, en JSON (NULL = como siempre). Ejemplo:
--   { "botonFondo": "#93341d",       -- null = el color de la letra, más tenue
--     "efecto": "sombra",            -- 'ninguno' | 'sombra' | 'borde'
--     "efectoColor": "#63382c" }
alter table public.portada
  add column if not exists estilo jsonb;
