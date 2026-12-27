# Deploy por imagens do GHCR: autenticação, versões e rollback

A VPS não compila nada: o GitHub Actions constrói, a VPS só baixa.

## Publicar

GitHub → Actions → `qarvon-images` → **Run workflow** (branch `main`).

- `versao` (opcional): tag legível extra, ex. `qcrm-1.0.0`.
- `reconstruir`: ignora o reaproveitamento (use para receber correções da imagem base).

Cada imagem (`qarvon-crm-app`, `-worker`, `-scheduler`) recebe as tags: SHA do commit,
`src-<hash do conteúdo>`, `latest` (só na `main`) e a `versao`. Componente sem mudança não é
reconstruído, só ganha as tags novas; o `/api/v1/health` dele segue mostrando o SHA do build que
o gerou. `app` e `worker` copiam o mesmo código, então mudam juntos; o `scheduler` só quando
muda `Dockerfile.scheduler` ou `docker/scheduler/`.

Variáveis: a imagem não leva nenhuma. Públicas (`NEXT_PUBLIC_*`) e segredos são lidos ao subir;
mudar variável é só **Deploy**, sem build. O workflow não precisa de secrets próprios.

## Autenticar a VPS no GHCR (uma vez)

1. GitHub → Settings → Developer settings → Personal access tokens (classic): escopo **somente**
   `read:packages`, com validade.
2. Na VPS, como o usuário que o EasyPanel usa (root):

```bash
docker login ghcr.io -u jhanryw
```

Cole o token no prompt de senha (não no comando). Quando o token vencer, repita.

## Atualizar pelo EasyPanel

1. Serviço Compose → arquivo `docker-compose.easypanel-ghcr.yml`.
2. No ambiente: `QCRM_IMAGE_TAG=<SHA completo do commit ou a versao>`. Não use `latest` em
   produção: não dá para saber o que está no ar nem voltar.
3. Confira `SUPABASE_DOCKER_NETWORK=qarvon_supabase-crm_default`. As redes `easypanel`
   (alias `qarvon_crm_app`) já estão no arquivo; `docker network connect` não é mais necessário.
4. Há migration nova na versão? Aplique **antes** do Deploy (ver o relatório da entrega).
5. **Deploy**, e confira:

```bash
docker ps --format '{{.Names}} {{.Image}} {{.Status}}' | grep -i qarvon
```
```bash
docker inspect -f '{{json .NetworkSettings.Networks}}' $(docker ps -q --filter name=app | head -1)
```
```bash
curl -fsS https://crm.qarvon.com/api/v1/health
```

O nome do projeto do Compose não muda, então os volumes `waha-data`/`waha-media` são os mesmos
(o pareamento sobrevive). Se trocar o serviço do EasyPanel por outro, eles **não** vão junto.

## Voltar atrás

Troque `QCRM_IMAGE_TAG` pelo valor anterior e faça **Deploy**. A imagem não reverte o banco:
se a versão trouxe migration, aplique o arquivo de rollback correspondente em `deploy/easypanel/sql/`
ou restaure o backup feito antes. Guarde as tags em uso; não apague versões antigas no GHCR.
