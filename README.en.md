# Qarvon CRM

🇧🇷 [Português](README.md) · 🇺🇸 [English](README.en.md) · 🇪🇸 [Español](README.es.md)

Customer service and sales management platform: WhatsApp conversations, contacts, opportunities
and sales in one place, with automation and metrics, on your own installation.

## What it does

| Area | Features |
|---|---|
| WhatsApp service | shared inbox, assignment and transfer between agents, media and audio, AI agents with human handoff |
| Contacts and opportunities | unified records, history, tags, import, deduplication |
| Pipeline and sales | configurable kanban pipelines, proposals, products, tabs and billing |
| Automation | event and time based rules, flow follow-ups, campaigns and cadences |
| Metrics | service, funnel, sales and operations indicators |
| Administration | users and roles, audit, invitations, LGPD (Brazilian data protection) tools |

## Multi-company architecture

Several companies share one installation. Every data row belongs to an organization, and isolation
is enforced in the database by Row Level Security, in addition to the checks in the routes.
Installation administration (superadministrator) is separate from each company's administration.

```
browser ──► app (Next.js) ──► Supabase (Postgres, Auth, Storage, Realtime)
              ▲    ▲                      ▲
 scheduler ───┘    └──── waha (WhatsApp)  │
                                          │
                   worker (queues, AI) ───┘
                   redis + srh (limits and cache)
```

## Integrations

- WhatsApp through WAHA; the official Meta channel and other channels, when configured.
- AI providers (Anthropic, OpenAI, Google, OpenRouter), with a key per company.
- Stores (Nuvemshop, Loja Integrada, Yampi), calendars (Google, Outlook), ads (Meta, Google),
  billing, external databases, webhooks, API and MCP.
- Optional modules per segment (hospitality, clinics and others), installed on demand.

Each integration depends on its own credentials and stays inactive without them.

## Privacy

Data stays in your installation. The announcement channel of the open-source base is off by default
here (`RECADOS_GERAL=desligado`); when on, it reads a public file.
The request carries no name, conversation, customer or version of your system.

## Stack

TypeScript (strict) · Next.js 16 and React 19 · Tailwind CSS · self-hosted Supabase (PostgreSQL 15,
with pgvector) · Node.js 22 and pnpm 9 · Redis · WAHA · Docker Compose · EasyPanel.

## Development

```
app/         screens and API routes
components/  interface components
lib/         domain and integrations
workers/     queue and AI process
supabase/    schema baseline and migrations
deploy/      EasyPanel installation
tests/       unit, database invariants and end to end
```

```bash
pnpm install
```

```bash
pnpm dev
```

```bash
pnpm typecheck
```

```bash
pnpm test:unit
```

## Deployment

The full guide, in Portuguese, is [`deploy/easypanel/README.md`](deploy/easypanel/README.md):
one-command database installation, superadministrator, variables and both ways to deploy (build in
EasyPanel or images from the GitHub Container Registry). Variables are listed in
[`deploy/easypanel/VARIAVEIS.md`](deploy/easypanel/VARIAVEIS.md) and the modularization proposal in
[`deploy/easypanel/MODULOS.md`](deploy/easypanel/MODULOS.md).

## License and origin

Qarvon CRM is built on an open-source base, the DeskcommCRM project (version 1.177.0), distributed
under the MIT license, Copyright (c) 2026 Rafael Melgaço, and maintained with the contributions of
its authors. The copyright notice and license are preserved in [`LICENSE`](LICENSE).
Dependencies follow their own licenses.
