# WhatsApp por QR Code (WAHA): operação, riscos e homologação

O canal principal é o WAHA (motor NOWEB), com QR Code. Não pede conta da Meta, app do
Facebook, WABA ID nem token da Cloud API. A API oficial e o Coexistence seguem no produto como
alternativas, sem serem requisito.

## Risco, para dizer ao cliente antes

Esta integração **não é oficial**: usa o protocolo do WhatsApp Web, contra os termos do
WhatsApp. O número pode ser restringido ou banido, sem aviso e sem recurso garantido. Os limites
de envio e o aquecimento reduzem o risco, não o eliminam. Não use para disparo não solicitado.
Recomende um número que a empresa possa perder sem parar a operação.

## Para a empresa

Conexões → conectar número → nome → QR Code na tela → ler no celular (Aparelhos conectados).
A lista mostra número, nome e estado; dali se reconecta, desconecta e exclui.

Cada empresa começa com **1 número**. Mais que isso, o superadministrador libera. Quem já tinha
mais ao aplicar a migration 9901 continua com o que tem.

## Para o superadministrador

`/admin/whatsapp`: empresas, números, estado, última mensagem, mudança de estado, erros de
webhook em 24 h e limite. Ações:

- **Pausar envios**: a empresa não envia nem religa; o que chega continua sendo gravado.
- **Desativar**: pausa e desliga a sessão no WAHA. Se o contêiner WAHA reiniciar, a sessão
  pode voltar a conectar (e a receber); o envio continua bloqueado. Para cortar de vez, peça à
  empresa para remover o aparelho no celular, ou exclua a conexão.
- **Liberar**: desfaz o bloqueio. A empresa reconecta se precisar.

Empresa suspensa: ninguém dela lê dados nem envia; mensagens recebidas continuam gravadas e
reaparecem na reativação.

## Limitações

- **Histórico**: o WAHA NOWEB entrega só o que o aparelho sincroniza ao parear (opção de acervo
  ligada). Não há garantia de histórico completo.
- **CPU e memória por sessão**: o WAHA não informa por sessão. Acompanhe o contêiner
  (`docker stats`) e divida pelo número de sessões.
- **Uma instância WAHA.** `WAHA_API_BASE_URL` é único. Para distribuir será preciso gravar a
  instância em cada conexão e escolher o endereço em `getWahaClient()`; não foi implementado.
- Mensagens temporárias, visualização única e recursos novos do WhatsApp podem não chegar.
- O produto herdado tem proxy de saída por número, "digitando" e intervalos entre envios. Não
  foram alterados; decida se quer oferecê-los.

## Homologação com números reais (só com autorização)

Testes automatizados usam dublês; nenhum conecta número. Para o teste real, use dois chips
exclusivos de homologação e um terceiro como "cliente".

1. Criar as empresas **Alfa** e **Beta**, um administrador em cada.
2. Alfa conecta o chip 1; Beta, o chip 2. Conferir número, nome e estado nas duas.
3. Do chip 3 para cada um: texto, áudio, imagem, vídeo, documento e resposta a uma mensagem.
   Responder pelo CRM com os mesmos tipos.
4. Conferir enviado → entregue → lido; enviar pelo próprio celular e ver a mensagem no CRM uma
   única vez; a tela atualiza sem F5.
5. Desligar o celular ou remover o aparelho; o estado muda; reconectar.
6. `docker restart` no WAHA; as sessões voltam sem novo QR.
7. **Isolamento**, logado na Alfa: não aparecem conversas, contatos nem mídias da Beta; trocar o
   id na URL de conversa, mídia, QR e conexão da Beta responde 404/403.
8. Alfa tenta um segundo número: recusado. O superadministrador libera; aceita.
9. Superadministrador pausa e desativa o número da Alfa; a Alfa não consegue religar.
10. Suspender a Alfa: nada dela é lido; Beta segue normal. Reativar: tudo volta.
11. Ao fim, remover os aparelhos nos celulares e excluir as conexões.

Registre para cada passo: passou/falhou, horário e o `request_id` do erro.
