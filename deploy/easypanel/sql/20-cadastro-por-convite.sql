-- Qarvon CRM · fecha o cadastro na própria instalação. Incluído pelo install.sql.
-- A linha do banco vale acima do SIGNUP_MODE.
insert into public.platform_settings (id, signup_mode)
values (1, 'so_convite')
on conflict (id) do update set signup_mode = excluded.signup_mode;
