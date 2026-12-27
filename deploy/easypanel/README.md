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

## Ordem de uma instalação nova

1. Enviar o código ao GitHub (ver "Antes do primeiro push").
2. Instalar o banco.
3. Preencher as variáveis e fazer o deploy.
4. Criar o superadministrador.

## Banco (Supabase self-hosted dedicado, banco novo)

Na VPS, com o repositório presente (um `git clone`, ou a pasta de código que o EasyPanel já
baixou, em geral `/etc/easypanel/projects/<projeto>/<serviço>/code`):

```bash
./deploy/easypanel/install.sh --env-file /caminho/do/.env
```

O script copia os SQL para o contêiner `qarvon_supabase-crm-db-1` (outro nome: `--container`),
pede a confirmação `instalar` e roda [`sql/install.sql`](sql/install.sql) numa transação só:
conferência do destino, extensões, `supabase/baseline.sql`, chaves de cifra, cadastro por
convite, registro e verificação. Se algo falhar, **nada fica no banco** e pode rodar de novo.

- A senha do Postgres é lida do próprio contêiner. As chaves `CPF_ENCRYPTION_KEY` e
  `NUVEMSHOP_OAUTH_ENCRYPTION_KEY` vêm do `--env-file`, do ambiente ou de um prompt sem eco,
  e têm de ser **as mesmas** dos serviços.
- O SQL que grava as chaves pode aparecer no log do Postgres se `log_statement=all` estiver ligado.
- Recusa: `public` com tabelas, instalação anterior, usuários já existentes no Auth
  (`--permitir-usuarios` se o Supabase for mesmo dedicado) e serviços auth/storage que ainda não
  criaram as próprias tabelas.
- `supabase/migrations/` **não** é aplicada: o baseline já a contém.

Conferir a qualquer momento:

```bash
./deploy/easypanel/install.sh --verificar
```

A saída esperada termina em `OK: instalação verificada.`, com cerca de 254 tabelas,
`cadastro = so_convite` e a última migration contemplada.

### Atualizações futuras

Faça backup e, no host Docker, na raiz de uma cópia do repositório, liste e depois aplique:

```bash
bash deploy/easypanel/sql/atualizar-qarvon.sh
```

```bash
bash deploy/easypanel/sql/atualizar-qarvon.sh --aplicar
```

Ele usa `docker exec` no contêiner `qarvon_supabase-crm-db-1` (`--container NOME` para outro). Sem
`--aplicar` a sessão é somente leitura. Não reaplica o baseline: registra cada migration em
`public.qarvon_migracoes` e mantém `private.qarvon_instalacao.ultima_migration`. Para desfazer use
`--reverter 9904`. Comandos de envio a partir do Mac: `ENTREGA-QCRM-00.5-a-04.md`. Não rode
`install.sh` em banco instalado (ele recusa).

## Rede do Supabase e conexão

O compose liga `app` e `worker` à rede `default` **e** à rede externa
`SUPABASE_DOCKER_NETWORK`, e o `app` também à rede `easypanel` com o alias `qarvon_crm_app`
(`EASYPANEL_DOCKER_NETWORK`, `EASYPANEL_APP_ALIAS`); não é preciso `docker network connect`.

```
SUPABASE_DOCKER_NETWORK=qarvon_supabase-crm_default
SUPABASE_DB_URL=postgresql://postgres:<SENHA_CODIFICADA>@qarvon_supabase-crm-db-1:5432/postgres
SUPABASE_SERVER_URL=http://qarvon_supabase-crm-kong-1:8000
```

`NEXT_PUBLIC_SUPABASE_URL` continua sendo o endereço **público** do Supabase (o navegador usa).
A senha na URL precisa ser codificada (`@ : / # ? % $` quebram a URL, e `$` é interpolado pelo
Compose). Para codificar sem deixar a senha no histórico:

```bash
python3 -c 'import getpass,urllib.parse; print(urllib.parse.quote(getpass.getpass("Senha: "), safe=""))'
```

## Superadministrador

Depois do banco instalado e do worker no ar. Descubra o nome do contêiner com
`docker ps --format '{{.Names}}' | grep worker` e rode, trocando `NOME_DO_WORKER`:

```bash
docker exec -it NOME_DO_WORKER sh -c 'read -p "E-mail: " OWNER_EMAIL; read -s -p "Senha: " OWNER_PASSWORD; echo; export OWNER_EMAIL OWNER_PASSWORD OWNER_ORG_NAME=Qarvon; node --import tsx scripts/bootstrap-owner.ts'
```

Rodar de novo com o mesmo e-mail **troca a senha** dessa conta.

## Deploy: build no EasyPanel ou imagens prontas

**Build no EasyPanel** (`docker-compose.easypanel.yml`, o atual). Os Dockerfiles reaproveitam o
store do pnpm e o cache do Next entre builds no mesmo host, e mudança em `deploy/`, `.github/`,
compose ou READMEs não invalida o build. Mudou **só variável** de ambiente: não há o que
compilar, basta recriar os contêineres. Pela linha de comando, na pasta do código, use o **mesmo
nome de projeto** do EasyPanel (veja em `docker compose ls`), senão sobe uma segunda pilha:

```bash
docker compose -p NOME_DO_PROJETO -f docker-compose.easypanel.yml up -d --no-build
```

(O EasyPanel costuma acrescentar um arquivo próprio para o domínio; `docker compose ls` mostra
todos os `-f` em uso, repita-os.)

No EasyPanel, o botão de deploy reaproveita as camadas em cache; não use "rebuild sem cache".

**Imagens do GHCR** (`docker-compose.easypanel-ghcr.yml`): a VPS só baixa. Publicação,
autenticação, versões e rollback: [`GHCR.md`](GHCR.md). Troca das credenciais padrão:
[`CREDENCIAIS.md`](CREDENCIAIS.md).

WhatsApp por QR Code (uso por empresa, riscos, homologação): [`WHATSAPP.md`](WHATSAPP.md).

## Worker e scheduler sem banco

O worker fica de pé e tenta de novo (5 s dobrando até 60 s) até o schema existir; aparece como
`unhealthy` enquanto espera. O scheduler só liga os crons quando `/api/v1/health` mostra o banco
ok (5 s até 5 min).

## Pontos de atenção

- Build do app: o type check precisa de mais de 4 GB de heap (`NODE_HEAP_MB`, padrão 6144).
- `WAHA_WEBHOOK_BASE_URL` e `WHATSAPP_HOOK_URL` usam o endereço **interno**: a rota global
  recusa o que chega pelo proxy.
- O cadastro direto na API do Supabase só fecha com `DISABLE_SIGNUP=true` na instância.
  O convite continua funcionando com ele ligado.
- A atualização pela tela do produto (kit `update.sh`/`agent.sh`) não se aplica aqui.

## E-mail e usuários

- Sem SMTP: o superadministrador cria empresas e usuários (senha provisória exibida na tela).
- Com convite: quem aceita precisa receber a confirmação, então configure o SMTP **no Supabase**
  (GoTrue) além do SMTP do CRM.

## GitHub Actions

Só `.github/workflows/qarvon-images.yml` está ativo, e é manual. Os herdados estão em
`.github/workflows-arquivados/`.
