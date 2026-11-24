import { describe, expect, it } from 'vitest';
import { deriveSheet } from './derive';
import { BARBARIAN, DWARF, SOLDIER, WARLOCK, WIZARD, classWith } from './fixtures';

/** Ficha de Mago nível 5, conjurador pleno. */
const wizardAt = (level: number) =>
  deriveSheet({ cls: WIZARD, species: null, background: null, level, conMod: 0, hpMode: 'average' });

describe('deriveSheet: espaços de magia', () => {
  it('lê o total por nível de magia da tabela do livro', () => {
    // Mago 5: 4 espaços de 1º, 3 de 2º, 2 de 3º.
    expect(wizardAt(5).derived.spell_slots).toEqual({ '1': 4, '2': 3, '3': 2 });
  });

  it('nível 1 tem só espaços de 1º', () => {
    expect(wizardAt(1).derived.spell_slots).toEqual({ '1': 2 });
  });

  it('nível 20 tem os nove níveis', () => {
    const slots = wizardAt(20).derived.spell_slots ?? {};
    expect(Object.keys(slots)).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9']);
  });

  it('classe que não conjura não projeta espaços', () => {
    expect(
      deriveSheet({ cls: BARBARIAN, species: null, background: null, level: 5, conMod: 2, hpMode: 'average' })
        .derived.spell_slots,
    ).toBeUndefined();
  });

  it('meio conjurador para no nível de magia que o livro imprime', () => {
    const paladin = classWith(WIZARD, {
      name: 'Paladin',
      level_table: {
        groups: [
          { title: '', columns: ['Channel Divinity', 'Prepared Spells'], rows: [] },
          { title: 'Spell Slots per Spell Level', columns: ['1', '2', '3', '4', '5'], rows: [] },
        ],
      },
    });
    // Tabela sem linhas não inventa número: só o que o livro traz entra.
    expect(
      deriveSheet({ cls: paladin, species: null, background: null, level: 5, conMod: 0, hpMode: 'average' })
        .derived.spell_slots,
    ).toBeUndefined();
  });
});

describe('deriveSheet: magia de pacto', () => {
  it('Bruxo não cabe no campo de 9 níveis e sai como aviso', () => {
    const projection = deriveSheet({
      cls: WARLOCK,
      species: null,
      background: null,
      level: 5,
      conMod: 1,
      hpMode: 'average',
    });
    // Bruxo 5: 2 espaços de nível 3.
    expect(projection.derived.spell_slots).toBeUndefined();
    expect(projection.notes).toEqual([
      { label: 'Magia de pacto', value: '2 espaços de nível 3, recuperados em descanso curto' },
    ]);
  });

  it('nível 1 do Bruxo: 1 espaço de nível 1, no singular', () => {
    const projection = deriveSheet({
      cls: WARLOCK,
      species: null,
      background: null,
      level: 1,
      conMod: 0,
      hpMode: 'average',
    });
    expect(projection.notes[0].value).toBe('1 espaço de nível 1, recuperado em descanso curto');
  });
});

describe('deriveSheet: PV e dados de vida', () => {
  it('PV pela média e um dado de vida por nível', () => {
    const projection = deriveSheet({
      cls: BARBARIAN,
      species: DWARF,
      background: null,
      level: 3,
      conMod: 2,
      hpMode: 'average',
    });
    // d12: 12 + 2 + (7 + 2) * 2 = 32.
    expect(projection.derived.hp_max).toBe(32);
    expect(projection.derived.hit_dice_max).toBe(3);
  });

  it('modo rolado não projeta PV (o número é do jogador)', () => {
    const projection = deriveSheet({
      cls: BARBARIAN,
      species: null,
      background: null,
      level: 3,
      conMod: 2,
      hpMode: 'rolled',
    });
    expect(projection.derived.hp_max).toBeUndefined();
    expect(projection.derived.hit_dice_max).toBe(3);
  });

  it('sem classe não há PV nem dado de vida', () => {
    const projection = deriveSheet({
      cls: null,
      species: DWARF,
      background: SOLDIER,
      level: 3,
      conMod: 2,
      hpMode: 'average',
    });
    expect(projection.derived.hp_max).toBeUndefined();
    expect(projection.derived.hit_dice_max).toBeUndefined();
  });

  it('nível fora da faixa é limitado a 1-20', () => {
    expect(wizardAt(99).derived.hit_dice_max).toBe(20);
    expect(wizardAt(0).derived.hit_dice_max).toBe(1);
    expect(wizardAt(Number.NaN).derived.hit_dice_max).toBe(1);
  });
});

describe('deriveSheet: campos e pendências', () => {
  it('junta o que classe, antecedente e espécie fixam', () => {
    const projection = deriveSheet({
      cls: BARBARIAN,
      species: DWARF,
      background: SOLDIER,
      level: 3,
      conMod: 2,
      hpMode: 'average',
    });
    expect(projection.derived.saving_throws).toEqual(['strength', 'constitution']);
    expect(projection.derived.armor_training).toEqual(['light', 'medium', 'shield']);
    expect(projection.derived.weapon_profs).toBe('Armas simples, Armas marciais');
    expect(projection.derived.skills).toEqual(['athletics', 'intimidation']);
    expect(projection.derived.size).toBe('Médio');
    expect(projection.derived.speed).toBe('9 m');
  });

  it('ferramentas de classe e de antecedente somam sem repetir', () => {
    const cls = classWith(BARBARIAN, { tool_proficiencies: ["Herbalism Kit", "Thieves' Tools"] });
    const background = {
      ...SOLDIER,
      tools: ["Herbalism Kit", "Forgery Kit"],
    };
    const projection = deriveSheet({
      cls,
      species: null,
      background,
      level: 1,
      conMod: 0,
      hpMode: 'average',
    });
    expect(projection.derived.tool_profs).toBe(
      'Kit de Herbalismo, Ferramentas de Ladrão, Kit de Falsificação',
    );
  });

  it('as pendências das três fontes aparecem juntas', () => {
    const projection = deriveSheet({
      cls: BARBARIAN,
      species: DWARF,
      background: SOLDIER,
      level: 3,
      conMod: 2,
      hpMode: 'average',
    });
    const labels = projection.pending.map((item) => item.label);
    expect(labels).toContain('Perícias');
    expect(labels).toContain('Aumento de atributo');
    expect(labels).toContain('Talento de origem');
    expect(labels).toContain('Traços de espécie');
  });

  it('é idempotente: projetar de novo dá o mesmo resultado', () => {
    const inputs = {
      cls: WIZARD,
      species: DWARF,
      background: SOLDIER,
      level: 7,
      conMod: 1,
      hpMode: 'average' as const,
    };
    expect(deriveSheet(inputs)).toEqual(deriveSheet(inputs));
  });
});

describe('deriveSheet: tabela do nível', () => {
  it('mostra as colunas da classe no nível, com o nome traduzido', () => {
    const projection = deriveSheet({
      cls: BARBARIAN,
      species: null,
      background: null,
      level: 5,
      conMod: 2,
      hpMode: 'average',
    });
    expect(projection.table).toEqual([
      { label: 'Fúrias', value: '3' },
      { label: 'Dano de Fúria', value: '+2' },
      { label: 'Maestria de Arma', value: '3' },
    ]);
  });

  it('não repete as colunas que viraram espaços de magia', () => {
    const projection = wizardAt(5);
    const labels = projection.table.map((item) => item.label);
    expect(labels).toEqual(['Truques', 'Magias Preparadas']);
    expect(labels).not.toContain('1');
  });

  it('célula vazia do livro ("—") não vira dica', () => {
    const projection = deriveSheet({
      cls: WIZARD,
      species: null,
      background: null,
      level: 1,
      conMod: 0,
      hpMode: 'average',
    });
    expect(projection.table.every((item) => item.value !== '—')).toBe(true);
  });

  it('classe nova, com coluna que o código não conhece, ainda mostra a linha', () => {
    const cls = classWith(BARBARIAN, {
      level_table: {
        groups: [{ title: '', columns: ['Surto de Glória'], rows: [['7'], ['8']] }],
      },
      translation: {},
    });
    const projection = deriveSheet({
      cls,
      species: null,
      background: null,
      level: 2,
      conMod: 0,
      hpMode: 'average',
    });
    expect(projection.table).toEqual([{ label: 'Surto de Glória', value: '8' }]);
  });
});
