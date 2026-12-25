-- Qarvon CRM · passo 4 de 4. Rodar DEPOIS do baseline.
-- Fecha o cadastro na própria instalação. A linha do banco vale acima do SIGNUP_MODE.
-- Reexecutar sobrescreve o que foi escolhido em /admin/cadastro.
insert into public.platform_settings (id, signup_mode)
values (1, 'so_convite')
on conflict (id) do update set signup_mode = excluded.signup_mode;
