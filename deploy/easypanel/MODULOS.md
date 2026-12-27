# Modularização — proposta (nada foi removido)

## Medida

Código sem testes em `app/`, `lib/`, `components/` e `workers/`: cerca de 1,05 milhão de linhas,
927 páginas e rotas. A contagem por módulo é por nome de caminho, portanto aproximada.

| Módulo | Linhas | Páginas/rotas | Runtime quando não usado |
|---|---|---|---|
| Prospecção e cold call | 26 mil | 17 | cron a cada minuto |
| Bancos externos (inclui drivers Oracle e MySQL, 5 MB) | 11 mil | 11 | nenhum processo |
| Cobrança | 11 mil | 14 | cron horário, sai cedo se desligada |
| Anúncios (Meta, Google) | 10 mil | 7 | nenhum processo próprio |
| Voz e telefonia (SIP) | 9 mil | 14 | ponte no worker só com WaCalls configurado; `voice-agent` e Asterisk fora deste compose |
| Clínicas (Amigo, Feegow) | 9 mil | 12 | cron a cada 5 min, sai cedo |
| Comandas, honorários, ouvidoria | 9 mil | 20 | nenhum processo próprio |
| Hotelaria | 8 mil | 17 | crons a cada 10 min e por hora, saem cedo |
| Lojas (Nuvemshop, Loja Integrada, Yampi) | 7 mil | 11 | só por evento |
| Cadências de e-mail | 5 mil | 13 | cron a cada minuto, sai cedo |

Juntos são cerca de 10% das linhas. **Retirá-los não transforma um build de 23–35 minutos num
build curto**: o ganho esperado é modesto e não foi medido. O núcleo domina a compilação.

## O que já existe

`lib/modulos/catalogo.ts` e `fn_modulo_instalar` instalam por demanda as tabelas, telas e rotas de
hotelaria, clínicas, cadências, comandas, honorários, ouvidoria e outros. Desligados, o custo de
runtime é pequeno. O código deles **continua sendo compilado**.

## Proposta, em ordem

1. **Agora, sem código:** não instalar os módulos que não serão vendidos; não configurar WaCalls;
   não subir `voice-agent`.
2. **Scheduler:** variável `CRONS_DESLIGADOS` para não agendar os crons de módulos ausentes.
   Pequeno, poupa chamadas e log.
3. **Medir antes de separar:** um build com `NEXT_TURBOPACK_TRACING=1` para saber quanto cada área
   custa na compilação e no type check.
4. **Só se a medida justificar:** mover telefonia e prospecção para pacotes do workspace, com um
   passo de build que deixa as rotas de fora. Mexe em rotas tipadas, testes e navegação.

Para o tempo de deploy, o ganho maior está em compilar fora da VPS (imagens no GHCR).
