import type { Section } from './types';

/**
 * Busca por coluna no board: `mage/class` busca "mage" só na coluna Classes.
 *
 * O pedaço depois da última `/` é o nome da coluna, comparado sem acento, sem
 * caixa e sem espaços, por prefixo (`class` casa `Classes`, `specie` casa
 * `Species`). As colunas do acervo do livro trocam de nome conforme a
 * campanha, então cada conceito aceita também o nome em português.
 */

/** Nome da coluna reduzido à chave de comparação. */
export function scopeKey(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '');
}

/**
 * Apelidos por conceito: `[prefixo do nome da coluna, apelidos aceitos]`. O
 * prefixo é o nome em inglês do acervo do livro; os apelidos incluem o
 * português, porque a coluna pode estar nomeada de um jeito ou de outro.
 */
const ALIASES: [string, string[]][] = [
  ['background', ['antecedente', 'antecedentes', 'background', 'backgrounds']],
  ['species', ['especie', 'especies', 'raca', 'racas', 'species']],
  ['class', ['classe', 'classes', 'class']],
  ['feat', ['talento', 'talentos', 'feat', 'feats']],
  ['equipment', ['equipamento', 'equipamentos', 'equipment', 'item', 'itens']],
  ['misc', ['misc', 'diversos', 'outros']],
  ['local', ['local', 'locais', 'place', 'places']],
  ['regi', ['regiao', 'regioes', 'region', 'regions']],
];

/** Coluna que casa com o escopo digitado (`class` -> Classes), se houver. */
export function sectionByScope(sections: Section[], scope: string): Section | null {
  const key = scopeKey(scope);
  if (!key) return null;
  for (const section of sections) {
    const name = scopeKey(section.name);
    if (name.startsWith(key)) return section;
    for (const [head, aliases] of ALIASES) {
      if (!name.startsWith(head)) continue;
      if (aliases.some((alias) => alias.startsWith(key))) return section;
    }
  }
  return null;
}
