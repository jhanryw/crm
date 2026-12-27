# Qarvon CRM

🇧🇷 [Português](README.md) · 🇺🇸 [English](README.en.md) · 🇪🇸 [Español](README.es.md)

Plataforma de atención y gestión comercial: conversaciones de WhatsApp, contactos, oportunidades
y ventas en un mismo lugar, con automatizaciones e indicadores, en una instalación propia.

## Qué hace

| Área | Recursos |
|---|---|
| Atención por WhatsApp | bandeja compartida, asignación y transferencia entre agentes, archivos y audio, agentes de IA con paso a una persona |
| Contactos y oportunidades | registro unificado, historial, etiquetas, importación, deduplicación |
| Pipeline y ventas | embudos configurables en kanban, propuestas, productos, comandas y cobro |
| Automatizaciones | reglas por evento y por tiempo, seguimientos en flujo, campañas y cadencias |
| Indicadores | métricas de atención, embudo, ventas y operación |
| Administración | usuarios y roles, auditoría, invitaciones, herramientas de LGPD (protección de datos de Brasil) |

## Arquitectura multiempresa

Varias empresas comparten la misma instalación. Cada fila de datos pertenece a una organización, y
el aislamiento se aplica en la base de datos con Row Level Security, además de las comprobaciones en
las rutas. La administración de la instalación (superadministrador) está separada de la de cada empresa.

```
navegador ──► app (Next.js) ──► Supabase (Postgres, Auth, Storage, Realtime)
                 ▲    ▲                      ▲
   scheduler ────┘    └──── waha (WhatsApp)  │
                                             │
                      worker (colas, IA) ────┘
                      redis + srh (límites y caché)
```

## Integraciones

- WhatsApp mediante WAHA; el canal oficial de Meta y otros canales, cuando se configuran.
- Proveedores de IA (Anthropic, OpenAI, Google, OpenRouter), con una clave por empresa.
- Tiendas (Nuvemshop, Loja Integrada, Yampi), agendas (Google, Outlook), anuncios (Meta, Google),
  cobro, bases de datos externas, webhooks, API y MCP.
- Módulos opcionales por sector (hotelería, clínicas y otros), instalados a pedido.

Cada integración depende de sus propias credenciales y queda inactiva sin ellas.

## Privacidad

Los datos quedan en su instalación. El canal de avisos de la base de código abierto viene apagado
(`RECADOS_GERAL=desligado`); si se enciende, consulta un archivo público.
El pedido no lleva nombre, conversación, cliente ni la versión de su sistema.

## Stack

TypeScript (estricto) · Next.js 16 y React 19 · Tailwind CSS · Supabase self-hosted (PostgreSQL 15,
con pgvector) · Node.js 22 y pnpm 9 · Redis · WAHA · Docker Compose · EasyPanel.

## Desarrollo

```
app/         pantallas y rutas de API
components/  componentes de interfaz
lib/         dominio e integraciones
workers/     proceso de colas e IA
supabase/    baseline del esquema y migraciones
deploy/      instalación en EasyPanel
tests/       unidad, invariantes de base de datos y de punta a punta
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

## Despliegue

La guía completa, en portugués, está en [`deploy/easypanel/README.md`](deploy/easypanel/README.md):
instalación de la base de datos con un comando, superadministrador, variables y las dos formas de
desplegar (compilar en EasyPanel o usar imágenes de GitHub Container Registry). Las variables están en
[`deploy/easypanel/VARIAVEIS.md`](deploy/easypanel/VARIAVEIS.md) y la propuesta de modularización en
[`deploy/easypanel/MODULOS.md`](deploy/easypanel/MODULOS.md).

## Licencia y origen

Qarvon CRM está construido sobre una base de código abierto, el proyecto DeskcommCRM (versión
1.177.0), distribuido bajo la licencia MIT, Copyright (c) 2026 Rafael Melgaço, y mantenido con las
contribuciones de sus autores. El aviso de copyright y la licencia se conservan en
[`LICENSE`](LICENSE). Las dependencias siguen sus propias licencias.
