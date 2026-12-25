-- Qarvon CRM · passo 1 de 4 (banco NOVO). Rodar como dono do banco, ANTES do baseline.
-- O baseline usa public.vector, public.citext e gin_trgm_ops, mas não cria as extensões.
create extension if not exists vector  with schema public;
create extension if not exists citext  with schema public;
create extension if not exists pg_trgm with schema public;
