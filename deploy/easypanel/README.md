# Qarvon CRM no EasyPanel — referência técnica

Base: DeskcommCRM `v1.177.0` (`ab4aff3a664b3d8928eb23b1b881858927aec52f`), licença MIT (`/LICENSE`).

## Deploy (um repositório: `qarvon-crm`, privado)

Serviço **Compose** no EasyPanel: origem GitHub, build path `/`, arquivo
`docker-compose.easypanel.yml`, "Create .env file" marcado, domínio apontando para o
serviço `app`, porta 3000. O EasyPanel pode pré-preencher o ambiente com o `.env.example`
da raiz (desenvolvimento): substitua por [`.env.minimal.example`](.env.minimal.example) (primeiro deploy) desta pasta
([`.env.example`](.env.example) mostra também as integrações).

Alternativa, se o Compose não servir: três serviços **App** do mesmo repositório
(`Dockerfile`, `Dockerfile.worker`, `Dockerfile.scheduler`), mais waha, redis e srh
pelas imagens oficiais, ajustando os nomes internos no ambiente.

## Serviços

| Serviço | Origem | Porta interna | Depende de |
|---|---|---|---|
| app | `Dockerfile` | 3000 | Supabase, srh, waha |
| worker | `Dockerfile.worker` | 8787 (`/healthz`) | Postgres, app, waha |
| scheduler | `Dockerfile.scheduler` | nenhuma | app |
| waha | `devlikeapro/waha:latest-2026.11.1` | 3000 | app (webhook) |
| srh | `hiett/serverless-redis-http` | 80 | redis |
| redis | `redis:7-alpine` | 6379 | — |

Só o app recebe domínio. Contexto de build dos três: raiz do repositório.
Comandos: os `CMD` das imagens, sem sobrescrever.
Variáveis: [`.env.minimal.example`](.env.minimal.example), classificadas em [`VARIAVEIS.md`](VARIAVEIS.md). Referência de compose: [`docker-compose.easypanel.yml`](../../docker-compose.easypanel.yml).

## Banco (instância Supabase dedicada, banco novo)

Rodar como dono do banco, com `-v ON_ERROR_STOP=1`, nesta ordem:

1. `deploy/easypanel/sql/00-extensoes.sql`
2. `supabase/baseline.sql` (não usar `supabase/migrations/`)
3. `deploy/easypanel/sql/10-segredos.sql` (instruções no cabeçalho)
4. `deploy/easypanel/sql/20-cadastro-por-convite.sql`

Atualização de banco existente **não** é essa sequência: ver `hostgator-setup-kit/update.sh`
(o baseline é reaplicado tolerando apenas os erros de "já existe").

## Primeiro superadministrador

No console do serviço **worker** (tem o código e o `tsx`), com as três variáveis só no comando:

```sh
OWNER_EMAIL='...' OWNER_PASSWORD='...' OWNER_ORG_NAME='Qarvon' \
  node --import tsx scripts/bootstrap-owner.ts
```

Rodar de novo com o mesmo e-mail **troca a senha** dessa conta.

## Pontos de atenção

- Build do app: o type check precisa de mais de 4 GB de heap (`NODE_HEAP_MB`, padrão 6144).
- `WAHA_WEBHOOK_BASE_URL` e `WHATSAPP_HOOK_URL` usam o endereço **interno**: a rota global
  recusa o que chega pelo proxy.
- O cadastro direto na API do Supabase só fecha com `DISABLE_SIGNUP=true` na instância.
  O convite continua funcionando com ele ligado.
- A atualização pela tela do produto (kit `update.sh`/`agent.sh`) não se aplica aqui:
  atualizar é `git push` e novo deploy, mais o banco quando o `baseline.sql` mudar.

## E-mail e usuários

- Sem SMTP: o superadministrador cria empresas e usuários (senha provisória exibida na tela).
- Com convite: quem aceita precisa receber a confirmação, então configure o SMTP **no Supabase**
  (GoTrue) além do SMTP do CRM.

## Antes do primeiro push

- **Desligue o GitHub Actions no repositório** (Settings → Actions → General → Disable).
  Os workflows herdados em `.github/workflows/` disparam em push na `main` (publicam
  imagens e cortam release) e por agenda, a cada 5 ou 15 minutos.
- Envie só a branch: `git push <remote> main`. Não use `--tags` (tags `v*` disparam publicação).
