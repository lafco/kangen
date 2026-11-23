/**
 * Preenchimento da ficha a partir do catálogo (classe e antecedente).
 *
 * Só entra o que o livro fixa: resistências, treinamento de armadura,
 * proficiências, atributo de conjuração e equipamento. O que ele deixa para o
 * jogador (perícias de classe, ferramentas, aumento de atributo, opção A/B do
 * equipamento, talento de origem) sai como **pendência**, nunca como valor
 * adivinhado.
 *
 * O vínculo é por nome: o texto do campo casa com o catálogo sem acento e sem
 * caixa, em português ou no nome do livro. Nada de id na ficha.
 */
import { abilitiesText as backgroundAbilitiesText, backgroundFeat, backgroundName, backgroundText } from './backgrounds';
import { abilityShort, className, classText, skillLabel } from './classes';
import { fold } from './fuzzy';
import {
  damageText,
  skillChoiceText as speciesSkillChoice,
  speciesSize,
  speedLabel,
} from './species';
import { ABILITIES, ARMOR_TRAINING_OPTIONS, SKILLS, equipmentLines } from './dnd';
import type {
  Ability,
  ArmorTraining,
  CoinKey,
  DndBackground,
  DndClass,
  DndSpecies,
  SkillKey,
} from './types';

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
  spellcasting_ability?: string;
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
  /** Rótulo curto ("Perícias", "Talento de origem"). */
  label: string;
  /** O que escolher, em uma linha. */
  detail: string;
  /** Presente quando a escolha é de perícias: a ficha resolve sem texto. */
  pick?: SkillPick;
  /** Presente quando o livro oferece A/B de equipamento: a ficha resolve no clique. */
  equipment?: EquipmentChoice;
  /** Presente quando a escolha é o aumento de atributo do antecedente. */
  abilities?: AbilityChoice;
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
  /** Texto do livro como está no campo: é esse trecho que a escolha troca. */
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

export interface Autofill {
  patch: SheetPatch;
  pending: PendingChoice[];
}

/**
 * Texto do livro para os códigos que a ficha mostra em português.
 *
 * São as únicas tabelas de-para que faltavam: armas e ferramentas vêm do
 * import como o livro imprime (`simple`, "Herbalism Kit"), e os nomes dos
 * instrumentos/ferramentas não estão na tradução da classe.
 */
const WEAPON_TEXT: Record<string, string> = {
  simple: 'Armas simples',
  martial: 'Armas marciais',
  'Martial weapons that have the Light property': 'Armas marciais com a propriedade Leve',
  'Martial weapons that have the Finesse or Light property':
    'Armas marciais com as propriedades Acuidade ou Leve',
};

const TOOL_TEXT: Record<string, string> = {
  "Calligrapher's Supplies": 'Suprimentos de Calígrafo',
  "Carpenter's Tools": 'Ferramentas de Carpinteiro',
  "Cartographer's Tools": 'Ferramentas de Cartógrafo',
  'Forgery Kit': 'Kit de Falsificação',
  'Herbalism Kit': 'Kit de Herbalismo',
  "Navigator's Tools": 'Ferramentas de Navegador',
  "Thieves' Tools": 'Ferramentas de Ladrão',
};

const TOOL_CHOICE_TEXT: Record<string, string> = {
  'Choose three Musical Instrument': 'escolha três instrumentos musicais',
  "Choose one type of Artisan's Tools or Musical Instrument":
    'escolha um tipo de ferramentas de artesão ou instrumento musical',
};

/** Código do atributo (`str`, `dex`, `strength`) como chave da ficha. */
export function abilityOf(code: string | undefined): Ability | null {
  const needle = (code ?? '').trim().toLowerCase();
  if (needle === '') return null;
  const found = ABILITIES.find(
    (ability) => ability.key === needle || ability.short.toLowerCase() === needle,
  );
  return found ? found.key : null;
}

/** Código de armadura do livro (`light`) como chave da ficha. */
function armorOf(code: string): ArmorTraining | null {
  return ARMOR_TRAINING_OPTIONS.find((option) => option.key === code)?.key ?? null;
}

/** Perícia do antecedente ("sleight of hand") como chave da ficha. */
export function skillOf(name: string): SkillKey | null {
  const needle = fold(name)
    .replace(/[\s'-]+/g, '_')
    .replace(/_+$/, '');
  return SKILLS.find((skill) => skill.key === needle)?.key ?? null;
}

/** Todas as perícias da ficha, para a escolha "à vontade". */
const ANY_SKILL: SkillKey[] = SKILLS.map((skill) => skill.key);

/** Chaves de perícia de uma lista do livro (`animal_handling`, "sleight of hand"). */
function skillKeysOf(names: string[]): SkillKey[] {
  return names.map(skillOf).filter((key): key is SkillKey => key !== null);
}

function weaponText(code: string): string {
  return WEAPON_TEXT[code] ?? code;
}

function toolText(name: string): string {
  return TOOL_TEXT[name] ?? name;
}

/** "Choose three Musical Instrument": escolha do jogador, não proficiência. */
function isChoice(text: string): boolean {
  return /^choose/i.test(text.trim());
}

function toolChoiceText(text: string): string {
  return TOOL_CHOICE_TEXT[text.trim()] ?? text;
}

/** Opções de perícia da classe ("escolha 2 entre ..."). */
function skillChoiceText(cls: DndClass): string {
  const count = cls.skill_count;
  if (cls.skill_options.length === 0) return `escolha ${count} perícias à vontade`;
  const names = cls.skill_options.map(skillLabel).join(', ');
  return `escolha ${count} entre ${names}`;
}

function equipmentIsChoice(text: string): boolean {
  return /escolha|choose/i.test(text);
}

/**
 * Moedas do livro em código de duas letras (`PO`, `GP`) na chave da ficha.
 *
 * A tabela depende do idioma do texto: `PP` é prata em português e platina no
 * livro em inglês, e o equipamento inicial só usa PE/PO em pt-BR.
 */
const COIN_CODES: Record<'pt' | 'en', Record<string, CoinKey>> = {
  pt: { pc: 'cp', pp: 'sp', pe: 'ep', po: 'gp', pl: 'pp' },
  en: { cp: 'cp', sp: 'sp', ep: 'ep', gp: 'gp', pp: 'pp' },
};

/** "15 PO" como moeda da ficha; `null` quando o item não é dinheiro. */
function coinOf(item: string, pt: boolean): { key: CoinKey; amount: number } | null {
  const match = /^(\d+)\s*([a-z]{2})$/i.exec(item.trim());
  if (!match) return null;
  const key = COIN_CODES[pt ? 'pt' : 'en'][match[2].toLowerCase()];
  if (!key) return null;
  return { key, amount: Number(match[1]) };
}

/**
 * Alternativas do equipamento inicial, lidas do texto do livro.
 *
 * O import guarda a escolha como o livro imprime ("Escolha A ou B: (A) … ; ou
 * (B) 90 PO"), então as opções saem do mesmo parser que a leitura da ficha já
 * usa (`equipmentLines`): cada marcador `(A)`/`(B)` é uma alternativa, e o que
 * é moeda (`15 PO`) sai dos itens para a carteira.
 */
export function equipmentChoiceOf(
  text: string,
  source: string,
  original = '',
): EquipmentChoice | null {
  const book = text.trim();
  if (book === '' || !equipmentIsChoice(book)) return null;
  const options = equipmentOptionsOf(book);
  if (options.length === 0) return null;

  // O nome do livro é o que casa com o catálogo: guarda a alternativa original
  // junto da traduzida, pela marca (A, B, C) que é a mesma nos dois textos.
  const alt = original.trim();
  if (alt !== '' && alt !== book) {
    for (const option of options) {
      const match = equipmentOptionsOf(alt).find((item) => item.label === option.label);
      if (match) option.altItems = match.items;
    }
  }

  return { text: book, source, options };
}

/** Alternativas de um trecho do livro, na ordem em que aparecem. */
function equipmentOptionsOf(book: string): EquipmentOption[] {
  const pt = /escolha/i.test(book);
  const options: EquipmentOption[] = [];
  for (const line of equipmentLines(book)) {
    for (const group of line.groups) {
      // Lista sem marcador não é alternativa: é o equipamento que o livro fixa.
      if (group.label === '') continue;
      const items: string[] = [];
      const coins: { key: CoinKey; amount: number }[] = [];
      for (const item of group.items) {
        const coin = coinOf(item, pt);
        if (coin) coins.push(coin);
        else items.push(item);
      }
      if (items.length === 0 && coins.length === 0) continue;
      options.push({ label: group.label, items, coins });
    }
  }
  return options;
}

/** "A ou B" — as marcas das alternativas, para a linha da pendência. */
export function equipmentOptionLetters(choice: EquipmentChoice): string {
  const letters = choice.options.map((option) => option.label);
  if (letters.length < 2) return letters.join('');
  return `${letters.slice(0, -1).join(', ')} ou ${letters[letters.length - 1]}`;
}

/** Texto sem espaços repetidos: a comparação de trechos do livro. */
function squeeze(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/** O trecho do livro ainda está no campo? `false` = a escolha já foi feita. */
export function equipmentHasChoice(field: string, choice: EquipmentChoice): boolean {
  const needle = squeeze(choice.text);
  return field.split(/\r?\n/).some((line) => squeeze(line).includes(needle));
}

/**
 * Campo de equipamento com o trecho do livro trocado pela alternativa.
 *
 * A linha da escolha sai inteira (o texto do livro não descreve mais a ficha);
 * quando a alternativa é só ouro, a linha some e o dinheiro vai para a
 * carteira, que é onde a ficha o lê.
 */
export function applyEquipmentChoice(
  field: string,
  choice: EquipmentChoice,
  option: EquipmentOption,
): string {
  const items = option.items.join(', ').trim();
  const needle = squeeze(choice.text);
  const lines: string[] = [];
  let replaced = false;
  for (const line of field.split(/\r?\n/)) {
    if (squeeze(line).includes(needle)) {
      replaced = true;
      if (items !== '') lines.push(items);
      continue;
    }
    if (line.trim() !== '') lines.push(line);
  }
  // Texto do livro fora do campo (ficha antiga ou já editada à mão): os itens
  // entram no fim, sem sobrescrever o que o jogador escreveu.
  if (!replaced && items !== '') lines.push(items);
  return lines.join('\n');
}

/** O que a classe fixa na ficha, e o que ela deixa para o jogador. */
export function classAutofill(cls: DndClass): Autofill {
  const patch: SheetPatch = {};
  const pending: PendingChoice[] = [];

  const saves = cls.saving_throws.map(abilityOf).filter((item): item is Ability => item !== null);
  if (saves.length > 0) patch.saving_throws = saves;

  const armor = cls.armor_training
    .map(armorOf)
    .filter((item): item is ArmorTraining => item !== null);
  if (armor.length > 0) patch.armor_training = armor;

  if (cls.weapon_proficiencies.length > 0) {
    patch.weapon_profs = cls.weapon_proficiencies.map(weaponText).join(', ');
  }

  const fixedTools = cls.tool_proficiencies.filter((text) => !isChoice(text));
  if (fixedTools.length > 0) patch.tool_profs = fixedTools.map(toolText).join(', ');

  const ability = abilityOf(cls.spellcasting?.ability);
  if (ability) patch.spellcasting_ability = ability;

  const equipment = classText(cls).starting_equipment.trim();
  if (equipment !== '') patch.equipment = equipment;

  if (cls.skill_count > 0) {
    const options = skillKeysOf(cls.skill_options);
    pending.push({
      label: 'Perícias',
      detail: skillChoiceText(cls),
      pick: { count: cls.skill_count, options: options.length > 0 ? options : ANY_SKILL },
    });
  }
  for (const tool of cls.tool_proficiencies.filter(isChoice)) {
    pending.push({ label: 'Ferramentas', detail: toolChoiceText(tool) });
  }
  const equipmentChoice = equipmentChoiceOf(equipment, className(cls), cls.starting_equipment);
  if (equipmentChoice) {
    pending.push({
      label: 'Equipamento',
      detail: `escolha a opção ${equipmentOptionLetters(equipmentChoice)} do livro`,
      equipment: equipmentChoice,
    });
  } else if (equipmentIsChoice(equipment)) {
    pending.push({ label: 'Equipamento', detail: 'escolha a opção A ou B do livro' });
  }

  return { patch, pending };
}

/** O que o antecedente fixa na ficha, e o que ele deixa para o jogador. */
export function backgroundAutofill(background: DndBackground): Autofill {
  const patch: SheetPatch = {};
  const pending: PendingChoice[] = [];

  const skills = background.skills
    .map(skillOf)
    .filter((item): item is SkillKey => item !== null);
  if (skills.length > 0) patch.skills = skills;

  const tools = background.tools.map(toolText).filter((text) => text !== '');
  if (tools.length > 0) patch.tool_profs = tools.join(', ');

  const equipment = backgroundText(background).equipment.trim();
  if (equipment !== '') patch.equipment = equipment;

  const blocks = background.abilities ?? [];
  if (blocks.length > 0) {
    pending.push({
      label: 'Aumento de atributo',
      detail: `${backgroundAbilitiesText(blocks)} à sua escolha`,
      abilities: {
        blocks: blocks
          .map((block) => ({
            weights: block.weights,
            options: block.from
              .map(abilityOf)
              .filter((item): item is Ability => item !== null),
          }))
          .filter((block) => block.options.length > 0),
      },
    });
  }

  const feat = backgroundFeat(background).trim();
  if (feat !== '') pending.push({ label: 'Talento de origem', detail: feat });

  const equipmentChoice = equipmentChoiceOf(
    equipment,
    backgroundName(background),
    background.equipment,
  );
  if (equipmentChoice) {
    pending.push({
      label: 'Equipamento',
      detail: `escolha a opção ${equipmentOptionLetters(equipmentChoice)} do livro`,
      equipment: equipmentChoice,
    });
  } else if (equipmentIsChoice(equipment)) {
    pending.push({ label: 'Equipamento', detail: 'escolha a opção A ou B do livro' });
  }

  return { patch, pending };
}

/**
 * O que a espécie fixa na ficha: tamanho e deslocamento. O resto (perícias,
 * resistência à escolha, visão no escuro) não tem campo ou é escolha do
 * jogador, e sai como pendência.
 */
export function speciesAutofill(species: DndSpecies): Autofill {
  const patch: SheetPatch = {
    size: speciesSize(species.size),
    speed: speedLabel(species.speed),
  };
  const pending: PendingChoice[] = [];

  if (species.skill_count > 0) {
    const detail =
      species.skill_options.length === 0
        ? `escolha ${species.skill_count} perícia${species.skill_count > 1 ? 's' : ''} à vontade`
        : `escolha ${speciesSkillChoice(species)}`;
    const options = skillKeysOf(species.skill_options);
    pending.push({
      label: 'Perícias',
      detail,
      pick: {
        count: species.skill_count,
        options: options.length > 0 ? options : ANY_SKILL,
      },
    });
  }

  if (species.resist_choices.length > 0) {
    const options = species.resist_choices.map(damageText).join(', ');
    pending.push({ label: 'Resistência', detail: `escolha entre ${options}` });
  }

  return { patch, pending };
}

/**
 * PV máximo pela média do livro: dado cheio no nível 1 e média (`dado/2 + 1`)
 * por nível extra, somando o modificador de Constituição em cada nível.
 *
 * É a opção que o livro imprime ao lado do dado, não uma regra: rolar PV
 * continua valendo, e por isso quem preenche a ficha só usa isso em campo
 * zerado.
 */
export function hitPoints(cls: DndClass, level: number, conMod: number): number {
  const die = cls.hit_die > 0 ? cls.hit_die : 8;
  const levels = Math.max(1, Math.trunc(level) || 1);
  const average = Math.floor(die / 2) + 1;
  return Math.max(1, die + conMod + (levels - 1) * (average + conMod));
}

/** "d8 · média 5 + CON por nível": a dica do card de dados de vida. */
export function hitDieHint(cls: DndClass): string {
  const die = cls.hit_die > 0 ? cls.hit_die : 8;
  return `d${die} por nível · média ${Math.floor(die / 2) + 1} + Constituição`;
}

/** "FOR, DES" — texto curto das resistências para a prévia. */
export function savingThrowsText(abilities: Ability[]): string {
  return abilities.map(abilityShort).join(', ');
}

/** "Leves, Médias" — texto curto do treinamento de armadura. */
export function armorText(keys: ArmorTraining[]): string {
  return keys
    .map((key) => ARMOR_TRAINING_OPTIONS.find((option) => option.key === key)?.label ?? key)
    .join(', ');
}

/** "Intuição, Religião" — texto curto das perícias. */
export function skillsText(keys: SkillKey[]): string {
  return keys.map(skillLabel).join(', ');
}
