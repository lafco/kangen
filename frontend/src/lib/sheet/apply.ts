/**
 * Reconcile entre a ficha, a projeção do livro e o que já foi aplicado.
 *
 * O problema que isto resolve: a ficha tem campos que o livro também define, e
 * os dois podem discordar. Manter sempre o do jogador congela a ficha no que foi
 * preenchido um dia; sobrescrever sempre apaga o que o jogador escreveu. A saída
 * é o merge de três vias, com o snapshot `applied` (o último valor derivado)
 * separando os dois casos:
 *
 * | ficha tem            | ação                                        |
 * | -------------------- | ------------------------------------------- |
 * | o valor do livro     | nada a fazer (já está certo)                |
 * | campo vazio, ou o último derivado | grava o derivado               |
 * | outra coisa          | o jogador editou: mantém e reporta override |
 *
 * E o inverso: o que saiu da projeção (troca de classe, de espécie, de nível)
 * só é limpo quando ainda está como o livro o deixou. Campo editado à mão
 * nunca é apagado por uma troca de catálogo.
 *
 * O snapshot vai junto da ficha (`characters.autofill.applied`), então o
 * reconcile é idempotente entre aberturas e entre aparelhos.
 */
import type { Ability, ArmorTraining, SkillKey, SkillProficiency, SpellSlot } from '../types';
import type { AppliedSnapshot, SheetDerived } from './types';

/** Campos da ficha que a projeção controla. O resto é sempre do jogador. */
export interface SheetState {
  size: string;
  speed: string;
  weapon_profs: string;
  tool_profs: string;
  resistances: string;
  spellcasting_ability: string;
  hp_max: number;
  hit_dice_max: number;
  saving_throws: Partial<Record<Ability, boolean>>;
  armor_training: Partial<Record<ArmorTraining, boolean>>;
  skills: Partial<Record<SkillKey, SkillProficiency>>;
  spell_slots: Record<string, SpellSlot>;
}

/**
 * De qual fonte do catálogo vem cada campo.
 *
 * Serve para não limpar campo de uma fonte que não resolveu: sem classe no
 * catálogo (texto livre, item apagado, catálogo ainda carregando) os campos da
 * classe não são "do livro deixou de definir", são "não há livro agora".
 */
const FIELD_SOURCE: Record<string, 'class' | 'background' | 'species'> = {
  saving_throws: 'class',
  armor_training: 'class',
  weapon_profs: 'class',
  // Ferramentas somam classe e antecedente; limpar pela classe é o caso comum.
  tool_profs: 'class',
  resistances: 'species',
  spellcasting_ability: 'class',
  hp_max: 'class',
  hit_dice_max: 'class',
  spell_slots: 'class',
  skills: 'background',
  size: 'species',
  speed: 'species',
};

/** Ajustes do reconcile. */
export interface ReconcileOptions {
  /**
   * "Usar o livro": sobrescreve também o que o jogador editou nos campos que o
   * catálogo define. O que o livro não define continua intocado — forçar não
   * apaga texto livre.
   */
  force?: boolean;
  /**
   * Fontes que resolveram no catálogo. Fonte ausente ou `false` não limpa os
   * campos dela quando a projeção não os define.
   */
  sources?: { class?: boolean; background?: boolean; species?: boolean };
}

/** O que muda na ficha agora, e o que o jogador já tinha editado. */
export interface Reconcile {
  patch: Partial<SheetState>;
  applied: AppliedSnapshot;
  /** Campos em que o livro queria uma coisa e a ficha tem outra. */
  overrides: string[];
  /** Campos que saíram do livro e foram limpos por estarem intocados. */
  cleared: string[];
}

/** Campos de texto simples que a projeção define por inteiro. */
const TEXT_FIELDS = [
  'size',
  'speed',
  'weapon_profs',
  'tool_profs',
  'resistances',
  'spellcasting_ability',
] as const;

/**
 * Números que a ficha pode ter rolado/ajustado: 0 conta como "nunca preenchido"
 * e o valor do jogador nunca é sobrescrito.
 */
const NUMBER_FIELDS = ['hp_max'] as const;

/**
 * Números que são sempre do livro.
 *
 * Dado de vida é um por nível da classe: não é escolha nem rolagem, e um valor
 * que ficasse para trás depois de subir (ou descer) de nível deixaria a ficha
 * incoerente. Quem quiser outra coisa ajusta a ficha à mão e desliga a classe.
 */
const FORCED_NUMBER_FIELDS = ['hit_dice_max'] as const;

/** Lista de um snapshot, tolerante a lixo (ficha editada à mão no banco). */
function listOf(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

/** Mapa de totais de um snapshot, tolerante a lixo. */
function totalsOf(value: unknown): Record<string, number> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const out: Record<string, number> = {};
  for (const [level, total] of Object.entries(value as Record<string, unknown>)) {
    if (typeof total === 'number') out[level] = total;
  }
  return out;
}

/**
 * Marca no mapa os valores que o livro quer marcar.
 *
 * Chave que o jogador desmarcou (o livro já tinha marcado e agora está vazia)
 * não volta: sem isso, todo reconcile reverteria a decisão dele.
 */
function reconcileFlags<T extends string>(
  current: Partial<Record<T, boolean>>,
  wanted: T[],
  applied: string[],
): { patch: Partial<Record<T, boolean>>; next: string[] } {
  const want = new Set<T>(wanted);
  // O snapshot vem do banco: as chaves são conferidas contra o que o livro quer.
  const had = new Set<T>(applied as T[]);
  const patch: Partial<Record<T, boolean>> = {};
  for (const key of want) {
    if (current[key]) continue;
    if (had.has(key)) continue;
    patch[key] = true;
  }
  for (const key of had) {
    if (want.has(key)) continue;
    if (current[key]) patch[key] = false;
  }
  return { patch, next: [...want] };
}

/**
 * Perícias do antecedente entram como proficientes.
 *
 * A perícia que o jogador já marcou (ou subiu para especialista) não é mexida;
 * a que saiu do antecedente só volta para "nenhuma" se ainda estava como o
 * antecedente a deixou.
 */
function reconcileSkills(
  current: Partial<Record<SkillKey, SkillProficiency>>,
  wanted: SkillKey[],
  applied: string[],
): { patch: Partial<Record<SkillKey, SkillProficiency>>; next: string[] } {
  const want = new Set<SkillKey>(wanted);
  const had = new Set<SkillKey>(applied as SkillKey[]);
  const patch: Partial<Record<SkillKey, SkillProficiency>> = {};
  for (const key of want) {
    const degree = current[key] ?? 'none';
    if (degree === 'none' && !had.has(key)) patch[key] = 'prof';
  }
  for (const key of had) {
    if (want.has(key)) continue;
    if ((current[key] ?? 'none') === 'prof') patch[key] = 'none';
  }
  return { patch, next: [...want] };
}

/**
 * Totais de espaços de magia.
 *
 * Só o total é do livro: o que foi gasto é do jogador e é preservado — e
 * limitado ao novo total, para a ficha não ficar com mais gastos que espaços.
 */
function reconcileSlots(
  current: Record<string, SpellSlot>,
  wanted: Record<string, number>,
  applied: Record<string, number>,
): { patch?: Record<string, SpellSlot>; next: Record<string, number>; overrides: string[] } {
  const next: Record<string, number> = {};
  const merged: Record<string, SpellSlot> = { ...current };
  const overrides: string[] = [];
  let touched = false;

  for (const [level, total] of Object.entries(wanted)) {
    const slot = current[level] ?? { total: 0, expended: 0 };
    next[level] = total;
    if (slot.total === total) continue;
    const untouched = slot.total === 0 || slot.total === applied[level];
    if (!untouched) {
      overrides.push(`spell_slots.${level}`);
      continue;
    }
    merged[level] = { total, expended: Math.min(slot.expended, total) };
    touched = true;
  }
  // Nível que saiu do livro (classe nova com menos espaços) zera o total, mas
  // só quando ainda é o total que o livro tinha posto ali.
  for (const [level, total] of Object.entries(applied)) {
    if (level in wanted) continue;
    const slot = current[level];
    if (!slot || slot.total === 0) continue;
    if (slot.total !== total) {
      overrides.push(`spell_slots.${level}`);
      continue;
    }
    merged[level] = { total: 0, expended: 0 };
    touched = true;
  }

  return { patch: touched ? merged : undefined, next, overrides };
}

/**
 * Aplica a projeção na ficha respeitando o que o jogador já mudou.
 *
 * Devolve só o que muda (`patch`), o snapshot novo (`applied`) e o que ficou
 * em conflito (`overrides`) — a ficha mostra os conflitos sem mexer neles.
 */
export function reconcile(
  state: SheetState,
  derived: SheetDerived,
  applied: AppliedSnapshot,
  options: ReconcileOptions = {},
): Reconcile {
  const force = options.force === true;
  /** A fonte do campo resolveu? Sem informação, assume que sim. */
  const resolved = (field: string): boolean => {
    const source = FIELD_SOURCE[field];
    return source === undefined || options.sources?.[source] !== false;
  };
  const patch: Partial<SheetState> = {};
  const next: AppliedSnapshot = {};
  const overrides: string[] = [];
  const cleared: string[] = [];

  for (const field of TEXT_FIELDS) {
    const value = derived[field];
    const was = applied[field];
    const current = state[field];
    if (value !== undefined) {
      next[field] = value;
      if (current === value) continue;
      if (force || current === was || current.trim() === '') patch[field] = value;
      else overrides.push(field);
      continue;
    }
    // Fonte que não resolveu (texto livre, item apagado, catálogo carregando):
    // o campo não é "o livro deixou de definir", é "não há livro agora".
    if (!resolved(field)) {
      if (typeof was === 'string') next[field] = was;
      continue;
    }
    // Saiu do livro: limpa só quando ninguém mexeu.
    if (typeof was === 'string') {
      if (current === was) {
        patch[field] = '';
        cleared.push(field);
      } else if (current.trim() !== '') {
        overrides.push(field);
      }
    }
  }

  for (const field of NUMBER_FIELDS) {
    const value = derived[field];
    const was = applied[field];
    const current = state[field];
    if (value === undefined) {
      if (!resolved(field) && typeof was === 'number') next[field] = was;
      continue;
    }
    next[field] = value;
    if (current === value) continue;
    if (force || current === was || current === 0) patch[field] = value;
    else overrides.push(field);
  }

  // O que é sempre do livro não pergunta: acompanha o nível.
  for (const field of FORCED_NUMBER_FIELDS) {
    const value = derived[field];
    if (value === undefined) continue;
    next[field] = value;
    if (state[field] !== value) patch[field] = value;
  }

  const saves = reconcileFlags(
    state.saving_throws,
    derived.saving_throws ?? [],
    resolved('saving_throws') ? listOf(applied.saving_throws) : [],
  );
  if (Object.keys(saves.patch).length > 0) patch.saving_throws = saves.patch;
  // Fonte que não resolveu mantém a memória: o que estava aplicado continua.
  next.saving_throws = resolved('saving_throws') ? saves.next : listOf(applied.saving_throws);

  const armor = reconcileFlags(
    state.armor_training,
    derived.armor_training ?? [],
    resolved('armor_training') ? listOf(applied.armor_training) : [],
  );
  if (Object.keys(armor.patch).length > 0) patch.armor_training = armor.patch;
  next.armor_training = resolved('armor_training')
    ? armor.next
    : listOf(applied.armor_training);

  const skills = reconcileSkills(
    state.skills,
    derived.skills ?? [],
    resolved('skills') ? listOf(applied.skills) : [],
  );
  if (Object.keys(skills.patch).length > 0) patch.skills = skills.patch;
  next.skills = resolved('skills') ? skills.next : listOf(applied.skills);

  if (derived.spell_slots) {
    const slots = reconcileSlots(
      state.spell_slots,
      derived.spell_slots,
      totalsOf(applied.spell_slots),
    );
    if (slots.patch) patch.spell_slots = slots.patch;
    next.spell_slots = slots.next;
    overrides.push(...slots.overrides);
  }

  return { patch, applied: next, overrides, cleared };
}
