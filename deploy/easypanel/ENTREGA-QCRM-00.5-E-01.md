# Entrega QCRM-00.5 (infraestrutura e segurança) e QCRM-01 (WhatsApp WAHA multiempresa)

Nada foi commitado, enviado, publicado ou executado na VPS. Nenhuma credencial foi trocada.

## O que mudou

| Área | Arquivos |
|---|---|
| Redes | `docker-compose.easypanel.yml`, `docker-compose.easypanel-ghcr.yml`, `deploy/easypanel/.env*.example` |
| Actions/GHCR | `.github/workflows/qarvon-images.yml`, `scripts/qarvon-hash-da-imagem.sh`, herdados em `.github/workflows-arquivados/`, `GHCR.md` (testes e documentos que apontavam para eles foram ajustados) |
| Credenciais | `deploy/easypanel/CREDENCIAIS.md`, `gerar-credenciais.sh` |
| Empresa suspensa | migration 9900, `app/api/v1/lgpd/{anonymize,requests}` |
| Conexões WAHA | migration 9901, `app/admin/(protected)/whatsapp`, `app/api/v1/admin/whatsapp`, `app/api/v1/channel-sessions/*`, `app/api/v1/webhooks/waha/[token]`, `lib/channels/bloqueio-da-plataforma.ts`, `lib/channels/connect-waha.ts`, `WHATSAPP.md` |

A conexão por QR, a lista, a reconexão, a exclusão e o envio e recebimento de mensagens já
existiam e foram reaproveitados. Não há integração paralela. O fluxo de mensagens não foi
alterado nem provado com número real.

## Publicar (nesta ordem)

1. Commit e push; GitHub → Actions → `qarvon-images` → Run workflow. Autenticação da VPS no
   GHCR: [`GHCR.md`](GHCR.md).
2. Backup, na VPS:

```bash
docker exec qarvon_supabase-crm-db-1 pg_dumpall -U supabase_admin | gzip > /root/qarvon-antes-9900-$(date +%F-%H%M).sql.gz
```

3. Migrations **antes** da imagem nova (o código novo consulta colunas e funções novas). Copie os
   dois arquivos para a VPS e aplique, um por vez, parando se houver erro:

```bash
docker exec -i qarvon_supabase-crm-db-1 sh -c 'PGPASSWORD="$POSTGRES_PASSWORD" psql -h 127.0.0.1 -U postgres -d postgres -v ON_ERROR_STOP=1' < 20261227000000_9900_qarvon_org_parada_sem_acesso_direto.sql
```

```bash
docker exec -i qarvon_supabase-crm-db-1 sh -c 'PGPASSWORD="$POSTGRES_PASSWORD" psql -h 127.0.0.1 -U postgres -d postgres -v ON_ERROR_STOP=1' < 20261227010000_9901_qarvon_limite_e_bloqueio_de_conexao.sql
```

```bash
docker exec qarvon_supabase-crm-db-1 sh -c "PGPASSWORD=\"\$POSTGRES_PASSWORD\" psql -h 127.0.0.1 -U postgres -d postgres -c \"update private.qarvon_instalacao set ultima_migration='20261227010000_9901_qarvon_limite_e_bloqueio_de_conexao'\""
```

4. No EasyPanel: compose `docker-compose.easypanel-ghcr.yml`, `QCRM_IMAGE_TAG=<SHA do commit>`,
   `EASYPANEL_DOCKER_NETWORK=easypanel`, `EASYPANEL_APP_ALIAS=qarvon_crm_app`, **Deploy**.
5. Conferir redes e `/api/v1/health` (comandos em `GHCR.md`), depois o roteiro de `WHATSAPP.md`.
6. Credenciais: em janela separada, depois que o deploy estiver estável (`CREDENCIAIS.md`).

## Voltar atrás

Volte `QCRM_IMAGE_TAG` e faça Deploy. Para desfazer o banco, rode, com o mesmo comando `psql`
acima, `sql/rollback-9901-limite-whatsapp.sql` e depois `sql/rollback-9900-org-parada.sql`
(as colunas novas ficam; nenhum dado é apagado). Restaurar o backup é o último recurso.

## Testes rodados (local)

- Unitários relacionados (554 arquivos): passam, depois de corrigir uma falha e repetir os que
  estouraram o tempo. Exceção: um caso de `atualizacao-confere-regras-de-isolamento`, que pede um
  locale que o macOS não tem.
- Banco (192 arquivos afetados): passam, exceto 8 arquivos (9 casos ou erros de montagem) que
  falham igual no schema sem estas mudanças (PostgreSQL 18 e o banco improvisado local).
- Rollbacks 9900 e 9901 aplicados e reaplicados sem erro. Typecheck sem erros (rodado antes do
  último ajuste pequeno em `channel-sessions/[id]/disabled`); lint sem erros.

## Pendências e limites

- Empresa suspensa: mensagens recebidas continuam gravadas (de propósito). Links assinados de
  mídia já emitidos valem até expirar. O canal de Realtime `org:<id>:queue` é público e leva
  apenas ids de conversa.
- Regra para migrations novas: policy de tabela da empresa passa por `fn_user_org_ids` ou
  `fn_user_role_in_org`; há teste que cobra.
- Chaves que cifram dados não entram na troca de credenciais (ver `CREDENCIAIS.md`).
- Imagens novas não construídas; redes e workflow não validados em ambiente real.
- Banco testado em PostgreSQL 18 local, não no 15 da VPS. A suíte completa de invariantes (877
  arquivos) não foi rodada, só os afetados.
- Cada empresa passa a ter limite de 1 número; libere mais em `/admin/whatsapp`.
- Tela `/admin/whatsapp` não foi provada no navegador.
- Limitações e riscos do WhatsApp: [`WHATSAPP.md`](WHATSAPP.md).

## Commit sugerido

```
feat(qarvon): redes e GHCR no EasyPanel, bloqueio de empresa suspensa e conexões WAHA por empresa
```
