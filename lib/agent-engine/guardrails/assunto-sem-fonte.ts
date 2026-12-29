/**
 * Agente comercial (QCRM-05): assunto afirmado sem NENHUMA menção no que a empresa
 * escreveu ou no que foi consultado no turno (prompt, memória, base, ferramentas).
 *
 * Determinístico e sem serviço externo. É a proteção BÁSICA: pega o agente falando
 * de um assunto que a empresa nunca documentou. NÃO pega contradição (o material diz
 * "não fazemos troca" e a resposta diz o contrário) nem material desatualizado.
 */
const ASSUNTOS: ReadonlyArray<readonly [nome: string, rotulo: string, re: RegExp]> = [
  ['disponibilidade', 'disponibilidade ou estoque', /\bestoque\b|\bdisponive(?:l|is)\b|\bpronta entrega\b|\besgotad/],
  ['entrega', 'entrega, frete ou prazo', /\bentreg|\bfrete\b|\bdias uteis\b|\bprazo/],
  ['garantia', 'garantia', /\bgarantia/],
  ['troca', 'troca, devolução ou reembolso', /\btroca(?:r|mos|s)?\b|\bdevoluc|\bdevolv|\breembols|\bestorn|\bcancelament/],
  ['pagamento', 'formas de pagamento', /\bpix\b|\bboleto|\bcartao|\bparcel|\ba vista\b/],
  ['desconto', 'desconto ou promoção', /\bdesconto|\bpromoc/],
];

const semAcento = (t: string): string => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const frases = (t: string): string[] => t.match(/[^.!?\n]+[.!?]*/g) ?? [];
/** Frase que não afirma: pergunta, ou promessa explícita de conferir. */
const NAO_AFIRMA =
  /\?\s*$|\bnao (?:tenho|sei|encontrei|consigo confirmar)\b|\bvou (?:verificar|confirmar|conferir|consultar|checar|chamar|passar)\b|\bpreciso (?:verificar|confirmar|conferir)\b/;
/** Instrução do prompt não é fonte: "nunca invente prazo" não documenta prazo nenhum. */
const INSTRUCAO = /\bnunca\b|\bnao (?:invente|prometa|afirme|informe|ofereca)\b|\bse (?:nao )?(?:souber|perguntarem)\b/;

export function assuntosSemFonte(candidata: string, material: readonly string[]): string[] {
  const fonte = frases(semAcento(material.join('\n')))
    .filter((f) => !INSTRUCAO.test(f))
    .join('\n');
  const afirmadas = frases(semAcento(candidata)).filter((f) => !NAO_AFIRMA.test(f.trim()));
  return ASSUNTOS.filter(([, , re]) => !re.test(fonte) && afirmadas.some((f) => re.test(f))).map(
    ([nome]) => `assunto:${nome}`,
  );
}

/** O agente disse que não sabe ou que vai conferir: a pergunta ficou sem resposta. */
export function adiouAResposta(resposta: string): boolean {
  return /\bnao (?:tenho (?:essa|a) informacao|sei informar|encontrei|consigo confirmar)\b|\b(?:vou|preciso) (?:verificar|confirmar|conferir|consultar|checar)\b/.test(
    semAcento(resposta),
  );
}

export function rotuloDoAssunto(nome: string): string {
  return ASSUNTOS.find(([n]) => n === nome)?.[1] ?? nome;
}
