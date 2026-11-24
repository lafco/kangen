import { describe, expect, it } from 'vitest';
import { reconcile, type SheetState } from './apply';
import type { AppliedSnapshot, SheetDerived } from './types';

/** Ficha em branco: o ponto de partida de toda ficha nova. */
function emptyState(): SheetState {
  return {
    size: '',
    speed: '',
    weapon_profs: '',
    tool_profs: '',
    resistances: '',
    spellcasting_ability: '',
    hp_max: 0,
    hit_dice_max: 0,
    saving_throws: {},
    armor_training: {},
    skills: {},
    spell_slots: {},
  };
}

describe('reconcile: campos de texto', () => {
  it('preenche campo vazio e registra o valor aplicado', () => {
    const result = reconcile(emptyState(), { size: 'Médio', speed: '9 m' }, {});
    expect(result.patch).toEqual({ size: 'Médio', speed: '9 m' });
    expect(result.applied).toMatchObject({ size: 'Médio', speed: '9 m' });
    expect(result.overrides).toEqual([]);
  });

  it('não mexe em campo que o jogador editou e reporta o conflito', () => {
    const state = { ...emptyState(), size: 'Pequeno' };
    const result = reconcile(state, { size: 'Médio' }, { size: 'Médio' });
    expect(result.patch).toEqual({});
    expect(result.overrides).toEqual(['size']);
  });

  it('acompanha o livro enquanto o campo ainda tem o valor aplicado', () => {
    // Aplicou 'Médio' na primeira vez; a espécie mudou e agora o livro quer
    // 'Pequeno' — o campo continua sendo do livro, então acompanha.
    const state = { ...emptyState(), size: 'Médio' };
    const result = reconcile(state, { size: 'Pequeno' }, { size: 'Médio' });
    expect(result.patch).toEqual({ size: 'Pequeno' });
  });

  it('limpa o campo que saiu do livro, quando ninguém editou', () => {
    const state = { ...emptyState(), spellcasting_ability: 'intelligence' };
    const result = reconcile(state, {}, { spellcasting_ability: 'intelligence' });
    expect(result.patch).toEqual({ spellcasting_ability: '' });
    expect(result.cleared).toEqual(['spellcasting_ability']);
  });

  it('mantém o campo editado à mão quando o livro deixa de defini-lo', () => {
    const state = { ...emptyState(), spellcasting_ability: 'sabedoria do clã' };
    const result = reconcile(state, {}, { spellcasting_ability: 'intelligence' });
    expect(result.patch).toEqual({});
    expect(result.overrides).toEqual(['spellcasting_ability']);
  });
});

describe('reconcile: resistências e treinamento', () => {
  it('marca o que o livro dá e guarda a lista', () => {
    const result = reconcile(emptyState(), { saving_throws: ['strength', 'constitution'] }, {});
    expect(result.patch.saving_throws).toEqual({ strength: true, constitution: true });
    expect(result.applied.saving_throws).toEqual(['strength', 'constitution']);
  });

  it('troca de classe: desmarca a resistência antiga e marca a nova', () => {
    const state = {
      ...emptyState(),
      saving_throws: { strength: true, constitution: true },
    };
    const result = reconcile(
      state,
      { saving_throws: ['intelligence', 'wisdom'] },
      { saving_throws: ['strength', 'constitution'] },
    );
    expect(result.patch.saving_throws).toEqual({
      intelligence: true,
      wisdom: true,
      strength: false,
      constitution: false,
    });
  });

  it('não remarca a resistência que o jogador desmarcou', () => {
    const state = { ...emptyState(), saving_throws: { strength: false } };
    const result = reconcile(
      state,
      { saving_throws: ['strength'] },
      { saving_throws: ['strength'] },
    );
    expect(result.patch).toEqual({});
  });

  it('não apaga a resistência que o jogador acrescentou por conta própria', () => {
    const state = { ...emptyState(), saving_throws: { dexterity: true } };
    const result = reconcile(state, { saving_throws: ['strength'] }, {});
    expect(result.patch.saving_throws).toEqual({ strength: true });
    expect(result.patch.saving_throws?.dexterity).toBeUndefined();
  });
});

describe('reconcile: perícias do antecedente', () => {
  it('entra como proficiente', () => {
    const result = reconcile(emptyState(), { skills: ['athletics'] }, {});
    expect(result.patch.skills).toEqual({ athletics: 'prof' });
  });

  it('respeita a perícia que o jogador subiu para especialista', () => {
    const state = { ...emptyState(), skills: { athletics: 'expert' as const } };
    const result = reconcile(state, { skills: ['athletics'] }, { skills: ['athletics'] });
    expect(result.patch).toEqual({});
  });

  it('troca de antecedente: devolve a perícia antiga a "nenhuma"', () => {
    const state = { ...emptyState(), skills: { athletics: 'prof' as const } };
    const result = reconcile(state, { skills: ['arcana'] }, { skills: ['athletics'] });
    expect(result.patch.skills).toEqual({ arcana: 'prof', athletics: 'none' });
  });

  it('não devolve a "nenhuma" a perícia que o jogador marcou por conta própria', () => {
    const state = { ...emptyState(), skills: { athletics: 'expert' as const } };
    const result = reconcile(state, {}, { skills: ['athletics'] });
    expect(result.patch).toEqual({});
  });
});

describe('reconcile: PV e dados de vida', () => {
  it('preenche PV e dados de vida em ficha zerada', () => {
    const result = reconcile(emptyState(), { hp_max: 32, hit_dice_max: 3 }, {});
    expect(result.patch).toEqual({ hp_max: 32, hit_dice_max: 3 });
  });

  it('PV rolado pelo jogador nunca é sobrescrito', () => {
    const state = { ...emptyState(), hp_max: 40, hit_dice_max: 3 };
    const result = reconcile(state, { hp_max: 32, hit_dice_max: 3 }, {});
    expect(result.patch).toEqual({});
    expect(result.overrides).toEqual(['hp_max']);
  });

  it('subir de nível recalcula o PV que ainda era o do livro', () => {
    const state = { ...emptyState(), hp_max: 14, hit_dice_max: 1 };
    const result = reconcile(state, { hp_max: 23, hit_dice_max: 2 }, { hp_max: 14, hit_dice_max: 1 });
    expect(result.patch).toEqual({ hp_max: 23, hit_dice_max: 2 });
  });

  it('descer de nível não mexe no PV que o jogador ajustou, mas o dado de vida acompanha', () => {
    const state = { ...emptyState(), hp_max: 30, hit_dice_max: 3 };
    const result = reconcile(state, { hp_max: 23, hit_dice_max: 2 }, { hp_max: 23, hit_dice_max: 2 });
    expect(result.patch).toEqual({ hit_dice_max: 2 });
    expect(result.overrides).toEqual(['hp_max']);
  });
});

describe('reconcile: espaços de magia', () => {
  const slots = (total: number, expended = 0) => ({ total, expended });

  it('cria os espaços do nível', () => {
    const result = reconcile(emptyState(), { spell_slots: { '1': 4, '2': 3 } }, {});
    expect(result.patch.spell_slots).toEqual({ '1': slots(4), '2': slots(3) });
  });

  it('preserva o que foi gasto e limita ao novo total', () => {
    const state = {
      ...emptyState(),
      spell_slots: { '1': slots(4, 3), '2': slots(3, 3) },
    };
    const result = reconcile(state, { spell_slots: { '1': 4, '2': 2 } }, { spell_slots: { '1': 4, '2': 3 } });
    expect(result.patch.spell_slots?.['2']).toEqual({ total: 2, expended: 2 });
    // O nível 1 não mudou: fica como está, com os gastos.
    expect(result.patch.spell_slots?.['1']).toEqual(slots(4, 3));
  });

  it('total digitado à mão é override e fica', () => {
    const state = { ...emptyState(), spell_slots: { '1': slots(6) } };
    const result = reconcile(state, { spell_slots: { '1': 4 } }, { spell_slots: { '1': 4 } });
    expect(result.patch).toEqual({});
    expect(result.overrides).toEqual(['spell_slots.1']);
  });

  it('nível de magia que saiu do livro é zerado, quando intocado', () => {
    const state = {
      ...emptyState(),
      spell_slots: { '1': slots(4, 1), '2': slots(3, 2) },
    };
    const result = reconcile(state, { spell_slots: { '1': 4 } }, { spell_slots: { '1': 4, '2': 3 } });
    expect(result.patch.spell_slots?.['2']).toEqual({ total: 0, expended: 0 });
  });

  it('nível de magia gasto à mão não é zerado pela troca de classe', () => {
    const state = { ...emptyState(), spell_slots: { '2': slots(5) } };
    const result = reconcile(state, { spell_slots: { '1': 4 } }, { spell_slots: { '1': 4, '2': 3 } });
    // O mapa devolvido é inteiro (a ficha guarda os nove níveis): o nível 2
    // continua com o total do jogador, e só ele aparece nos conflitos.
    expect(result.patch.spell_slots?.['2']).toEqual(slots(5));
    expect(result.overrides).toContain('spell_slots.2');
  });
});

describe('reconcile: resistências', () => {
  it('a resistência fixa da espécie entra no campo', () => {
    const result = reconcile(emptyState(), { resistances: 'veneno' }, {});
    expect(result.patch.resistances).toBe('veneno');
  });

  it('a escolha do jogador fica e vira divergência', () => {
    const state = { ...emptyState(), resistances: 'fogo' };
    const result = reconcile(state, { resistances: 'veneno' }, {});
    expect(result.patch.resistances).toBeUndefined();
    expect(result.overrides).toEqual(['resistances']);
  });

  it('trocar de espécie limpa a resistência que o livro tinha posto', () => {
    const state = { ...emptyState(), resistances: 'veneno' };
    const result = reconcile(state, {}, { resistances: 'veneno' }, { sources: { species: true } });
    expect(result.patch.resistances).toBe('');
  });
});

describe('reconcile: fonte que não resolveu', () => {
  it('não limpa os campos da classe quando não há classe no catálogo', () => {
    // Cenário: a classe da ficha é texto livre (ou o catálogo ainda carrega).
    const state = {
      ...emptyState(),
      saving_throws: { strength: true },
      hp_max: 32,
      spell_slots: { '1': { total: 2, expended: 0 } },
    };
    const applied = {
      saving_throws: ['strength'],
      hp_max: 32,
      spell_slots: { '1': 2 },
    };
    const result = reconcile(state, {}, applied, { sources: { class: false } });
    expect(result.patch).toEqual({});
    expect(result.overrides).toEqual([]);
    // E a memória continua lá, para quando a classe resolver.
    expect(result.applied.saving_throws).toEqual(['strength']);
    expect(result.applied.hp_max).toBe(32);
  });

  it('com a fonte resolvida, o campo que saiu do livro é limpo', () => {
    const state = { ...emptyState(), saving_throws: { strength: true } };
    const result = reconcile(state, {}, { saving_throws: ['strength'] }, { sources: { class: true } });
    expect(result.patch.saving_throws).toEqual({ strength: false });
  });

  it('a espécie que não resolveu não é limpa, e o campo dela continua', () => {
    const state = { ...emptyState(), size: 'Médio' };
    const result = reconcile(state, {}, { size: 'Médio' }, { sources: { species: false } });
    expect(result.patch).toEqual({});
    expect(result.applied.size).toBe('Médio');
  });
});

describe('reconcile: forçar o livro', () => {
  it('sobrescreve o campo editado quando o jogador pede o valor do livro', () => {
    const state = { ...emptyState(), size: 'Pequeno' };
    const result = reconcile(state, { size: 'Médio' }, { size: 'Médio' }, { force: true });
    expect(result.patch).toEqual({ size: 'Médio' });
    expect(result.overrides).toEqual([]);
  });

  it('forçar não apaga o que o livro não define', () => {
    const state = { ...emptyState(), weapon_profs: 'Espada do avô' };
    const result = reconcile(state, {}, {}, { force: true });
    expect(result.patch).toEqual({});
  });

  it('por padrão não força nada', () => {
    const state = { ...emptyState(), size: 'Pequeno' };
    expect(reconcile(state, { size: 'Médio' }, { size: 'Médio' }).patch).toEqual({});
  });
});

describe('reconcile: idempotência', () => {
  it('aplicar o mesmo derivado duas vezes não muda mais nada', () => {
    const derived: SheetDerived = {
      size: 'Médio',
      speed: '9 m',
      saving_throws: ['strength'],
      skills: ['athletics'],
      hp_max: 23,
      hit_dice_max: 2,
      spell_slots: { '1': 2 },
    };
    const applied: AppliedSnapshot = {};
    const first = reconcile(emptyState(), derived, applied);
    const nextState: SheetState = { ...emptyState(), ...first.patch } as SheetState;
    const second = reconcile(nextState, derived, first.applied);
    expect(second.patch).toEqual({});
    expect(second.overrides).toEqual([]);
    expect(second.applied).toEqual(first.applied);
  });
});
