import { describe, expect, it } from 'vitest';
import { backgroundAutofill, classAutofill, speciesAutofill } from './sources';
import { BARBARIAN, DWARF, SOLDIER, WIZARD, classWith } from './fixtures';
import { backgroundText } from '../backgrounds';
import { classText } from '../classes';

describe('classAutofill', () => {
  it('marca o que a classe fixa', () => {
    const { patch } = classAutofill(BARBARIAN);
    expect(patch.saving_throws).toEqual(['strength', 'constitution']);
    expect(patch.armor_training).toEqual(['light', 'medium', 'shield']);
    expect(patch.weapon_profs).toBe('Armas simples, Armas marciais');
    expect(patch.equipment).toBe(classText(BARBARIAN).starting_equipment);
    // Classe sem ferramenta e sem conjuração não escreve nesses campos.
    expect(patch.tool_profs).toBeUndefined();
    expect(patch.spellcasting_ability).toBeUndefined();
  });

  it('a escolha de perícia sai como pendência com a lista do livro', () => {
    const { pending } = classAutofill(BARBARIAN);
    const pick = pending.find((item) => item.label === 'Perícias');
    expect(pick?.pick?.count).toBe(2);
    expect(pick?.pick?.options).toEqual([
      'animal_handling',
      'athletics',
      'intimidation',
      'nature',
      'perception',
      'survival',
    ]);
    expect(pick?.detail).toBe(
      'escolha 2 entre Adestrar Animais, Atletismo, Intimidação, Natureza, Percepção, Sobrevivência',
    );
  });

  it('o equipamento A/B vira pendência resolvível, não texto adivinhado', () => {
    const { pending } = classAutofill(BARBARIAN);
    const equipment = pending.find((item) => item.label === 'Equipamento');
    expect(equipment?.detail).toBe('escolha a opção A ou B do livro');
    expect(equipment?.equipment?.options.map((option) => option.label)).toEqual(['A', 'B']);
  });

  it('conjurador traz o atributo de conjuração', () => {
    const { patch } = classAutofill(WIZARD);
    expect(patch.spellcasting_ability).toBe('intelligence');
    expect(patch.saving_throws).toEqual(['intelligence', 'wisdom']);
  });

  it('escolha de ferramenta vira pendência, ferramenta fixa vai para o campo', () => {
    const cls = classWith(BARBARIAN, {
      tool_proficiencies: ["Herbalism Kit", 'Choose three Musical Instrument'],
    });
    const { patch, pending } = classAutofill(cls);
    expect(patch.tool_profs).toBe('Kit de Herbalismo');
    expect(pending.find((item) => item.label === 'Ferramentas')?.detail).toBe(
      'escolha três instrumentos musicais',
    );
  });

  it('classe sem lista de perícias oferece a escolha à vontade', () => {
    const cls = classWith(WIZARD, { skill_options: [] });
    const pick = classAutofill(cls).pending.find((item) => item.label === 'Perícias');
    expect(pick?.detail).toBe('escolha 2 perícias à vontade');
    expect(pick?.pick?.options.length).toBe(18);
  });
});

describe('backgroundAutofill', () => {
  it('marca as perícias fixas e o equipamento', () => {
    const { patch } = backgroundAutofill(SOLDIER);
    expect(patch.skills).toEqual(['athletics', 'intimidation']);
    expect(patch.equipment).toBe(backgroundText(SOLDIER).equipment);
  });

  it('deixa o aumento de atributo como escolha do jogador', () => {
    const choice = backgroundAutofill(SOLDIER).pending.find(
      (item) => item.label === 'Aumento de atributo',
    );
    expect(choice?.detail).toBe('+2/+1 ou +1/+1/+1 em FOR, DES, CON à sua escolha');
    expect(choice?.abilities?.blocks).toEqual([
      { weights: [2, 1], options: ['strength', 'dexterity', 'constitution'] },
      { weights: [1, 1, 1], options: ['strength', 'dexterity', 'constitution'] },
    ]);
  });

  it('o talento de origem sai no nome traduzido', () => {
    const feat = backgroundAutofill(SOLDIER).pending.find(
      (item) => item.label === 'Talento de origem',
    );
    expect(feat?.feat?.name).toBe('Atacante Selvagem');
    expect(feat?.detail).toBe('Atacante Selvagem');
  });

  it('o equipamento A/B do antecedente também é resolvível no clique', () => {
    const equipment = backgroundAutofill(SOLDIER).pending.find(
      (item) => item.label === 'Equipamento',
    );
    expect(equipment?.equipment?.source).toBe('Soldado');
    expect(equipment?.equipment?.options[0].altItems).toContain('Healer’s Kit'.replace('’', "'"));
  });
});

describe('speciesAutofill', () => {
  it('preenche tamanho e deslocamento', () => {
    const { patch } = speciesAutofill(DWARF);
    expect(patch).toEqual({ size: 'Médio', speed: '9 m' });
  });

  it('os traços do livro viram pendência resolvível no clique', () => {
    const traits = speciesAutofill(DWARF).pending.find(
      (item) => item.label === 'Traços de espécie',
    );
    expect(traits?.traits?.speciesId).toBe(DWARF.id);
    expect(traits?.traits?.items.map((trait) => trait.name)).toEqual([
      'Visão no Escuro',
      'Resiliência Anã',
      'Robustez Anã',
      'Conhecimento em Pedra',
    ]);
    // O texto do livro vai junto: é ele que vira nota da linha criada.
    expect(traits?.traits?.items[0].body).toBe('Você tem Visão no Escuro com alcance de 36 m.');
    expect(traits?.detail).toBe(
      'Visão no Escuro, Resiliência Anã, Robustez Anã, Conhecimento em Pedra',
    );
  });

  it('perícia e resistência à escolha saem como pendência', () => {
    const species = {
      ...DWARF,
      skill_count: 1,
      skill_options: ['insight', 'perception'],
      resist_choices: ['fire', 'cold'],
    };
    const { pending } = speciesAutofill(species);
    const pick = pending.find((item) => item.label === 'Perícias');
    expect(pick?.detail).toBe('escolha 1 entre Intuição, Percepção');
    expect(pick?.pick).toEqual({ count: 1, options: ['insight', 'perception'] });
    expect(pending.find((item) => item.label === 'Resistência')?.detail).toBe(
      'escolha entre fogo, frio',
    );
  });

  it('espécie sem traço no livro não cria pendência de traços', () => {
    const bare = { ...DWARF, traits: [], translation: { name: 'Anão' } };
    expect(speciesAutofill(bare).pending.map((item) => item.label)).toEqual([]);
  });

  it('espécie de tamanho "Pequeno ou Médio" assume o maior', () => {
    expect(speciesAutofill({ ...DWARF, size: 'S/M' }).patch.size).toBe('Médio');
  });
});
