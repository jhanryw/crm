-- Qarvon CRM · marca a instalação: é o ponto de partida das atualizações futuras.
create table private.qarvon_instalacao (
  instalado_em     timestamptz not null default now(),
  versao_base      text not null,
  ultima_migration text not null
);
revoke all on table private.qarvon_instalacao from public;
insert into private.qarvon_instalacao (versao_base, ultima_migration)
values (:'versao_base', :'ultima_migration');
