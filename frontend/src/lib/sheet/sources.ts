/**
 * Fontes do preenchimento: o que a classe, o antecedente e a espécie entregam.
 *
 * Só entra o que o livro fixa: resistências, treinamento de armadura,
 * proficiências, atributo de conjuração, tamanho, deslocamento e equipamento.
 * O que ele deixa para o jogador (perícias de classe, ferramentas, aumento de
 * atributo, opção A/B do equipamento, talento de origem) sai como **pendência**,
 * nunca como valor adivinhado.
 *
 * O vínculo com o catálogo é por nome, hoje; a fase de identidade estável do
 * plano (`~/epics/ficha-autofill/plan.md`) troca isso por id com o texto como
 * fallback de homebrew.
 */
import {
  abilitiesText as backgroundAbilitiesText,
  backgroundFeat,
  backgroundName,
  backgroundText,
} from '../backgrounds';
import { className, classText, skillLabel } from '../classes';
import {
  damageText,
  skillChoiceText as speciesSkillChoice,
  speciesDefaultSize,
  speciesTraits,
  speedLabel,
} from '../species';
import {
  ANY_SKILL,
  armorOf,
  abilityOf,
  isChoice,
  skillKeysOf,
  skillOf,
  toolChoiceText,
  toolText,
  weaponText,
} from './codes';
import { equipmentChoiceOf, equipmentIsChoice, equipmentOptionLetters } from './equipment';
import type { Ability, ArmorTraining, DndBackground, DndClass, DndSpecies, SkillKey } from '../types';
import type { Autofill, PendingChoice, SheetPatch } from './types';

/** Opções de perícia da classe ("escolha 2 entre ..."). */
function skillChoiceText(cls: DndClass): string {
  const count = cls.skill_count;
  if (cls.skill_options.length === 0) return `escolha ${count} perícias à vontade`;
  const names = cls.skill_options.map(skillLabel).join(', ');
  return `escolha ${count} entre ${names}`;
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
      id: 'class:skills',
      label: 'Perícias',
      detail: skillChoiceText(cls),
      source: 'class',
      pick: { count: cls.skill_count, options: options.length > 0 ? options : ANY_SKILL },
    });
  }
  for (const tool of cls.tool_proficiencies.filter(isChoice)) {
    pending.push({
      id: 'class:tools',
      label: 'Ferramentas',
      detail: toolChoiceText(tool),
      source: 'class',
    });
  }
  const equipmentChoice = equipmentChoiceOf(equipment, className(cls), cls.starting_equipment, 'class');
  if (equipmentChoice) {
    pending.push({
      id: 'class:equipment',
      label: 'Equipamento',
      detail: `escolha a opção ${equipmentOptionLetters(equipmentChoice)} do livro`,
      equipment: equipmentChoice,
    });
  } else if (equipmentIsChoice(equipment)) {
    pending.push({
      id: 'class:equipment',
      label: 'Equipamento',
      detail: 'escolha a opção A ou B do livro',
    });
  }

  return { patch, pending };
}

/** O que o antecedente fixa na ficha, e o que ele deixa para o jogador. */
export function backgroundAutofill(background: DndBackground): Autofill {
  const patch: SheetPatch = {};
  const pending: PendingChoice[] = [];

  const skills = background.skills.map(skillOf).filter((item): item is SkillKey => item !== null);
  if (skills.length > 0) patch.skills = skills;

  const tools = background.tools.map(toolText).filter((text) => text !== '');
  if (tools.length > 0) patch.tool_profs = tools.join(', ');

  const equipment = backgroundText(background).equipment.trim();
  if (equipment !== '') patch.equipment = equipment;

  const blocks = background.abilities ?? [];
  if (blocks.length > 0) {
    pending.push({
      id: 'background:abilities',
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
  if (feat !== '') {
    pending.push({
      id: 'background:feat',
      label: 'Talento de origem',
      detail: feat,
      source: 'background',
      feat: { name: feat },
    });
  }

  const equipmentChoice = equipmentChoiceOf(
    equipment,
    backgroundName(background),
    background.equipment,
    'background',
  );
  if (equipmentChoice) {
    pending.push({
      id: 'background:equipment',
      label: 'Equipamento',
      detail: `escolha a opção ${equipmentOptionLetters(equipmentChoice)} do livro`,
      equipment: equipmentChoice,
    });
  } else if (equipmentIsChoice(equipment)) {
    pending.push({
      id: 'background:equipment',
      label: 'Equipamento',
      detail: 'escolha a opção A ou B do livro',
    });
  }

  return { patch, pending };
}

/**
 * O que a espécie fixa na ficha: tamanho e deslocamento. O resto (perícias,
 * resistência à escolha, visão no escuro) não tem campo ou é escolha do
 * jogador, e sai como pendência; os traços viram linhas de "Traços de
 * espécie" no clique, com o texto do livro.
 */
export function speciesAutofill(species: DndSpecies): Autofill {
  const patch: SheetPatch = {
    size: speciesDefaultSize(species.size),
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
      id: 'species:skills',
      label: 'Perícias',
      detail,
      source: 'species',
      pick: {
        count: species.skill_count,
        options: options.length > 0 ? options : ANY_SKILL,
      },
    });
  }

  if (species.resist_choices.length > 0) {
    const options = species.resist_choices.map(damageText).join(', ');
    pending.push({
      id: 'species:resist',
      label: 'Resistência',
      detail: `escolha entre ${options}`,
      source: 'species',
    });
  }

  const traits = speciesTraits(species).filter((trait) => trait.name.trim() !== '');
  if (traits.length > 0) {
    pending.push({
      id: 'species:traits',
      label: 'Traços de espécie',
      detail: traits.map((trait) => trait.name).join(', '),
      traits: { items: traits, speciesId: species.id },
    });
  }

  return { patch, pending };
}
