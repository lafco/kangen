/**
 * Formas da ficha derivada do catálogo.
 *
 * São os DTOs que circulam entre os parsers do livro (`codes`, `equipment`),
 * as fontes (`classAutofill` e companhia) e a ficha: o que o livro **fixa**
 * (`SheetPatch`), o que ele **deixa para o jogador** (`PendingChoice`) e o
 * caminho para o jogador resolver cada pendência (`SkillPick`, `EquipmentChoice`,
 * `AbilityChoice`, `FeatChoice`).
 *
 * Tudo aqui é forma, não regra: quem lê o livro são as fontes, e quem aplica na
 * ficha é o modal.
 */
import type {
  Ability,
  ArmorTraining,
  CoinKey,
  DndSpeciesTrait,
  SkillKey,
} from '../types';

/** Campos da ficha que o catálogo consegue preencher. */
export interface SheetPatch {
  /** Resistências em que a ficha deve marcar proficiência. */
  saving_throws?: Ability[];
  /** Treinamentos de armadura a marcar. */
  armor_training?: ArmorTraining[];
  /** Perícias fixas (as do antecedente), marcadas como proficientes. */
  skills?: SkillKey[];
  weapon_profs?: string;
  tool_profs?: string;
  /** Resistências a dano ("veneno"); a escolha é do jogador, a fixa é do livro. */
  resistances?: string;
  spellcasting_ability?: string;
  /**
   * Texto do equipamento inicial como o livro o imprime.
   *
   * Não é escrito no campo da ficha: o equipamento virou escolha A/B com
   * linhas de equipamento (fase 5 do plano), e o campo é prosa do jogador.
   */
  equipment?: string;
  /** Tamanho por extenso ("Médio"), como a ficha escreve. */
  size?: string;
  /** Deslocamento em metros ("9 m"). */
  speed?: string;
}

/**
 * Escolha de perícia que o livro deixa para o jogador.
 *
 * A ficha resolve no clique: as opções viram botões e o que já foi marcado sai
 * da lista de pendências.
 */
export interface SkillPick {
  /** Quantas perícias escolher. */
  count: number;
  /** Perícias que podem ser escolhidas, nas chaves da ficha. */
  options: SkillKey[];
}

/** Escolha (ou dado) que o livro deixa para o jogador preencher à mão. */
export interface PendingChoice {
  /**
   * Id estável da pendência (`class:tools`, `species:resist`): é o que o
   * jogador dispensa quando resolve por fora, e o que sobrevive à tradução.
   */
  id?: string;
  /** Rótulo curto ("Perícias", "Talento de origem"). */
  label: string;
  /**
   * Fonte que abriu a pendência. É a chave em `autofill.choices` quando o
   * jogador resolve — o que faz a resolução sobreviver a reabrir a ficha e a
   * troca de fonte saber o que limpar.
   */
  source?: 'class' | 'school' | 'background' | 'species';
  /** O que escolher, em uma linha. */
  detail: string;
  /** Presente quando a escolha é de perícias: a ficha resolve sem texto. */
  pick?: SkillPick;
  /** Presente quando o livro oferece A/B de equipamento: a ficha resolve no clique. */
  equipment?: EquipmentChoice;
  /** Presente quando a escolha é o aumento de atributo do antecedente. */
  abilities?: AbilityChoice;
  /** Presente quando o antecedente concede um talento: a ficha o põe em Talentos. */
  feat?: FeatChoice;
  /** Presente quando a espécie traz traços: a ficha os põe em Traços de espécie. */
  traits?: TraitsChoice;
  /**
   * Escolha entre variantes nomeadas (tipo de terreno do Círculo da Terra):
   * a chave guarda a escolha, as opções viram botões.
   */
  variants?: { key: string; options: string[] };
  /**
   * Escolha entre nomes do catálogo (subclasse): o clique grava no campo da
   * ficha (`label`) e a pendência fecha.
   */
  options?: string[];
}

/**
 * Traços que a espécie concede.
 *
 * O livro guarda os traços dentro da espécie (`dnd_species.traits`), sem id
 * próprio: o clique cria uma linha em "Traços de espécie" com o nome do traço
 * e o texto do livro nas notas, e o vínculo com a espécie fica na linha
 * (`character_entries.species_id`). É por ele que trocar de espécie limpa só o
 * que veio do livro, sem tocar no traço escrito à mão.
 */
export interface TraitsChoice {
  /** Traços do livro, com nome e texto traduzidos. */
  items: DndSpeciesTrait[];
  /** Espécie do catálogo: é ela que marca a origem das linhas criadas. */
  speciesId: string;
}

/**
 * Talento de origem concedido pelo antecedente.
 *
 * O livro imprime a variante junto do nome (`Magic Initiate (Cleric)`), então o
 * texto é guardado como está: é ele que vira o nome da linha em Talentos. Quem
 * casa isso com o catálogo é a ficha, que tem a lista à mão.
 */
export interface FeatChoice {
  /** Nome do talento como o antecedente o imprime. */
  name: string;
}

/** Uma alternativa do equipamento inicial: "(A) Espada, Escudo e 15 PO". */
export interface EquipmentOption {
  /** Marca da alternativa no livro ("A"). */
  label: string;
  /** Itens que entram na ficha, sem as moedas. */
  items: string[];
  /**
   * Os mesmos itens no original do livro, na mesma ordem.
   *
   * O catálogo guarda o nome do livro em inglês; é por ele que o item do
   * equipamento inicial casa com a ficha ("Handaxe" e não "Machados de Mão").
   * Ausente quando o texto já está no original.
   */
  altItems?: string[];
  /** Moedas da alternativa, já na chave da ficha (`{key: 'gp', amount: 15}`). */
  coins: { key: CoinKey; amount: number }[];
}

/** Escolha A/B do equipamento inicial, com as alternativas do livro. */
export interface EquipmentChoice {
  /** De quem é o equipamento, na chave da ficha (`class`, `background`). */
  key: 'class' | 'background';
  /** Texto do livro como o catálogo o imprime (para a linha da pendência). */
  text: string;
  /** De quem é o equipamento (classe ou antecedente), para o rótulo. */
  source: string;
  /** Alternativas na ordem do livro. */
  options: EquipmentOption[];
}

/** Um bloco de aumento de atributo do antecedente (`+2/+1` ou `+1/+1/+1`). */
export interface AbilityBlock {
  /** Peso de cada escolha, na ordem: `[2, 1]` ou `[1, 1, 1]`. */
  weights: number[];
  /** Atributos em que o bloco pode ser gasto. */
  options: Ability[];
}

/** Aumento de atributo do antecedente: a escolha é do jogador, não do livro. */
export interface AbilityChoice {
  blocks: AbilityBlock[];
}

/** O que uma fonte do catálogo (classe, antecedente, espécie) entrega. */
export interface Autofill {
  patch: SheetPatch;
  pending: PendingChoice[];
}

/** Como o PV máximo é calculado nesta ficha. */
export type HpMode = 'average' | 'rolled';

/**
 * O que o livro quer nesta ficha, por campo.
 *
 * É a saída da projeção (`deriveSheet`) e a entrada do reconcile: só os campos
 * que o catálogo define, sem olhar para o que a ficha já tem.
 */
export interface SheetDerived {
  size?: string;
  speed?: string;
  weapon_profs?: string;
  tool_profs?: string;
  /** Resistências a dano ("veneno"); a escolha é do jogador, a fixa é do livro. */
  resistances?: string;
  spellcasting_ability?: string;
  /** PV máximos pela média; ausente no modo `rolled` ou sem classe. */
  hp_max?: number;
  /** Dados de vida: um por nível da classe. */
  hit_dice_max?: number;
  saving_throws?: Ability[];
  armor_training?: ArmorTraining[];
  skills?: SkillKey[];
  /** Total de espaços de magia por nível (só o total; gastos são do jogador). */
  spell_slots?: Record<string, number>;
}

/**
 * Último valor derivado por campo (`characters.autofill.applied`).
 *
 * Guarda o que o livro queria, não o que a ficha ficou: um campo em override
 * continua com o valor do livro aqui, e é isso que faz o override persistir em
 * vez de a ficha tentar aplicar de novo a cada abertura.
 */
export interface AppliedSnapshot {
  [field: string]: unknown;
}
