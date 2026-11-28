<script lang="ts">
  import { store } from '../store.svelte.js';
  import { fold, rankFuzzy } from '../fuzzy';
  import { monsterName } from '../bestiary';
  import { spellName } from '../spells';
  import { itemName } from '../items';
  import { className } from '../classes';
  import { speciesName } from '../species';
  import { backgroundName } from '../backgrounds';
  import { featCategoryLabel, featName } from '../feats';
  import TaskCard from './TaskCard.svelte';
  import Icon from './Icon.svelte';
  import Select from './Select.svelte';
  import NoteEditor from './NoteEditor.svelte';
  import {
    kindIcon,
    kindLabel,
    linkBodyFromTarget,
    linkKind,
    linkTargetId,
    noteToken,
    parseNoteTokens,
    type NoteTargetKind,
  } from '../noteTokens';
  import { stripBold } from '../noteMarkup';
  import type { NoteEditorHandle } from '../noteEditor';
  import type { JournalEntry } from '../types';

  const WEEKDAYS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
  const MONTHS = [
    'janeiro',
    'fevereiro',
    'março',
    'abril',
    'maio',
    'junho',
    'julho',
    'agosto',
    'setembro',
    'outubro',
    'novembro',
    'dezembro',
  ];

  /** Item do menu flutuante: um comando do `/` ou um alvo do `@`. */
  interface MenuItem {
    id: string;
    label: string;
    hint: string;
    /** Ícone da linha (os comandos do `/` não têm). */
    icon?:
      | 'card'
      | 'shield'
      | 'monster'
      | 'spell'
      | 'item'
      | 'book'
      | 'paw'
      | 'scroll'
      | 'award';
    /** Comando do `/` (só os comandos têm). */
    command?: string;
    /** Alvo do `@`: o vínculo que escolher o item cria. */
    target?: LinkTarget;
  }

  /** O que a nota pode citar com `@` e o vínculo que isso cria. */
  interface LinkTarget {
    kind: NoteTargetKind;
    id: string;
    /** Rótulo em português (o que o embutido mostra). */
    label: string;
    /** Nome do livro em inglês, que também casa a busca. */
    alt: string;
    /** Tipo e dado extra, à direita da linha do menu. */
    hint: string;
  }

  const SLASH_COMMANDS: MenuItem[] = [
    { id: 'negrito', command: 'bold', label: 'Negrito', hint: '**texto**' },
    { id: 'checklist', command: 'checklist', label: 'Checklist', hint: '1.' },
    { id: 'data', command: 'data', label: 'Data de hoje', hint: '' },
    { id: 'hora', command: 'hora', label: 'Hora atual', hint: '' },
  ];

  /** Quantos alvos o `@` lista de uma vez. */
  const MAX_TARGETS = 12;

  /**
   * Sem tipo digitado, quantos alvos de cada tipo entram na lista. O catálogo
   * tem centenas de itens: sem o teto, `@a` devolveria doze monstros e nenhuma
   * magia.
   */
  const PER_KIND = 3;

  /** Palavras que filtram o `@` por tipo (`classe mago`), em pt e em inglês. */
  const KIND_ALIASES: [NoteTargetKind, string[]][] = [
    ['card', ['card', 'cards']],
    ['ficha', ['ficha', 'fichas', 'pc', 'pcs']],
    ['monstro', ['monstro', 'monstros', 'monster', 'monsters']],
    ['magia', ['magia', 'magias', 'spell', 'spells']],
    ['item', ['item', 'itens', 'items']],
    ['classe', ['classe', 'classes', 'class']],
    ['especie', ['especie', 'especies', 'raca', 'racas', 'species']],
    ['antecedente', ['antecedente', 'antecedentes', 'background', 'backgrounds']],
    ['talento', ['talento', 'talentos', 'feat', 'feats']],
  ];

  /**
   * Tipo a partir de uma palavra: o alias inteiro (`magia`, `pc`) ou um pedaço
   * dele. O prefixo mínimo evita que `@ma` vire "só magias" no meio de uma
   * busca por "Mage Armor"; quem digita `:` ou `*` já declarou a intenção, por
   * isso esses aceitam pedaços menores.
   */
  function kindByWord(word: string, minLength: number): NoteTargetKind | null {
    const key = fold(word);
    if (!key) return null;
    for (const [kind, aliases] of KIND_ALIASES) {
      if (aliases.some((alias) => alias === key || (key.length >= minLength && alias.startsWith(key)))) {
        return kind;
      }
    }
    return null;
  }

  /**
   * Separa o tipo do termo. Três formas, todas equivalentes:
   *
   * - `classe mago` — o tipo como primeira palavra;
   * - `classe:mago` — colado no termo, como os escopos do `Ctrl+K`;
   * - `mago*classe` — o termo primeiro e o tipo depois do `*` (ou
   *   `classe*mago`: o `*` funciona nos dois sentidos).
   *
   * Sem tipo reconhecido, a consulta inteira é o termo: `:` e `*` soltos
   * continuam sendo texto de busca.
   */
  function parseTargetQuery(query: string): { kind: NoteTargetKind | null; term: string } {
    const trimmed = query.trim();
    if (!trimmed) return { kind: null, term: '' };

    // `mago*classe` e `*classe` (o `*` separa termo e tipo, em qualquer ordem).
    // No meio da digitação (`mago*`) o `*` ainda não tem tipo depois: o texto
    // antes dele continua sendo o termo, para a lista não piscar vazia.
    const star = /^(.*?)\s*\*\s*(\S*)$/.exec(trimmed);
    if (star) {
      const right = kindByWord(star[2], 3);
      if (right) return { kind: right, term: star[1].trim() };
      const left = kindByWord(star[1], 3);
      if (left) return { kind: left, term: star[2].trim() };
      return { kind: null, term: star[1].trim() };
    }

    // `classe:mago`.
    const colon = /^([^\s:*]+):(.*)$/.exec(trimmed);
    if (colon) {
      const kind = kindByWord(colon[1], 3);
      if (kind) return { kind, term: colon[2].trim() };
    }

    // `classe mago` e `classe` sozinho.
    const space = /^(\S+)(?:\s+(.*))?$/.exec(trimmed);
    if (space) {
      const kind = kindByWord(space[1], 4);
      if (kind) return { kind, term: (space[2] ?? '').trim() };
    }

    return { kind: null, term: trimmed };
  }

  const editors = new Map<string, NoteEditorHandle>();
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  /** Coluna das notas gerais: recebe o foco quando as Notas abrem na lista. */
  let listEl = $state<HTMLElement | null>(null);
  /** Último foco aplicado (token do store + dia) para não repetir a cada render. */
  let focused = { token: -1, date: '' };
  /** Termo da busca da grade de notas (título e texto). */
  let noteQuery = $state('');

  /**
   * Menu aberto no editor: `/` (comandos) ou `@` (vínculos), ancorado no cursor.
   * `start`/`end` é o trecho do gatilho que o item escolhido substitui.
   */
  let menu = $state<{
    entryId: string;
    trigger: '/' | '@';
    start: number;
    end: number;
    query: string;
    top: number;
    left: number;
  } | null>(null);
  let menuIndex = $state(0);

  /**
   * Nota aberta em modo leitura: sem caret, com a busca no `/` e os saltos de
   * bookmark no teclado. Vale só para a tela cheia da nota.
   */
  let reading = $state(false);

  const date = $derived(store.journalDate);
  const entries = $derived(store.journalEntries);
  const mode = $derived(store.journalMode);
  /** No RPG as Notas não têm dia: só notas gerais, sem o alternador Dia/Notas. */
  const notesOnly = $derived(store.journalNotesOnly);
  const notes = $derived(store.journalNotes);
  /** Nota aberta em tela cheia; `null` mostra a grade com todas as notas. */
  const openNote = $derived(notes.find((note) => note.id === store.journalOpenNoteId) ?? null);
  /** Bookmarks da nota aberta (o servidor antigo pode não trazer o campo). */
  const openBookmarks = $derived(openNote?.bookmarks ?? []);
  /** Grade de notas filtrada pela busca: o título e o texto casam o termo. */
  const notesShown = $derived.by(() => {
    const term = noteQuery.trim();
    if (!term) return notes;
    const needle = fold(term);
    return notes.filter(
      (note) => fold(note.title).includes(needle) || fold(note.content).includes(needle),
    );
  });
  const cards = $derived(store.journalDayTasks);
  const projects = $derived(store.visibleProjects.filter((p) => !p.is_journal));

  /** Nome do projeto de um card (os cards do `@` cruzam as campanhas). */
  function projectName(id: string | null): string {
    if (!id) return '';
    return store.projects.find((project) => project.id === id)?.name ?? '';
  }

  /**
   * Alvos do `@`: cards do perfil ativo, fichas e os catálogos da Mesa. Sem
   * termo, a lista mostra os primeiros de cada tipo. Fora do perfil `dnd` só
   * entram cards: ficha, monstro, magia e item são acervo da Mesa.
   */
  const linkTargets = $derived.by<LinkTarget[]>(() => {
    const targets: LinkTarget[] = [];
    const journalProjectId = store.journalProject?.id;
    for (const task of store.visibleNoteTasks) {
      // Os cards do container "Notas" são o diário, não um lugar a citar.
      if (task.project_id === journalProjectId) continue;
      const project = projectName(task.project_id);
      targets.push({
        kind: 'card',
        id: task.id,
        label: task.title,
        alt: '',
        hint: project ? `Card · ${project}` : 'Card',
      });
    }
    if (store.profile === 'dnd') {
      for (const character of store.characters) {
        targets.push({
          kind: 'ficha',
          id: character.id,
          label: character.name,
          alt: '',
          hint: character.class ? `Ficha · ${character.class}` : 'Ficha',
        });
      }
      for (const monster of store.bestiary) {
        targets.push({
          kind: 'monstro',
          id: monster.id,
          label: monsterName(monster),
          alt: monster.name,
          hint: `Monstro · ND ${monster.cr}`,
        });
      }
      for (const spell of store.spells) {
        targets.push({
          kind: 'magia',
          id: spell.id,
          label: spellName(spell),
          alt: spell.name,
          hint: spell.level === 0 ? 'Magia · truque' : `Magia · ${spell.level}º nível`,
        });
      }
      for (const item of store.items) {
        targets.push({
          kind: 'item',
          id: item.id,
          label: itemName(item),
          alt: item.name,
          hint: item.rarity ? `Item · ${item.rarity}` : 'Item',
        });
      }
      for (const cls of store.classes) {
        targets.push({
          kind: 'classe',
          id: cls.id,
          label: className(cls),
          alt: cls.name,
          hint: `Classe · d${cls.hit_die}`,
        });
      }
      for (const species of store.species) {
        targets.push({
          kind: 'especie',
          id: species.id,
          label: speciesName(species),
          alt: species.name,
          hint: 'Espécie',
        });
      }
      for (const background of store.backgrounds) {
        targets.push({
          kind: 'antecedente',
          id: background.id,
          label: backgroundName(background),
          alt: background.name,
          hint: 'Antecedente',
        });
      }
      for (const feat of store.feats) {
        const category = featCategoryLabel(feat.category);
        targets.push({
          kind: 'talento',
          id: feat.id,
          label: featName(feat),
          alt: feat.name,
          hint: category ? `Talento · ${category}` : 'Talento',
        });
      }
    }
    return targets;
  });

  /** Itens do menu aberto: comandos do `/` ou alvos do `@`, filtrados pelo termo. */
  const menuItems = $derived.by<MenuItem[]>(() => {
    const current = menu;
    if (!current) return [];
    if (current.trigger === '/') {
      const needle = current.query.trim().toLowerCase();
      return SLASH_COMMANDS.filter((command) => command.id.startsWith(needle));
    }
    const { kind: scope, term } = parseTargetQuery(current.query);
    // Tipo digitado: a lista é só daquele tipo, sem o teto por tipo.
    if (scope) {
      const pool = linkTargets.filter((target) => target.kind === scope);
      return rankFuzzy(
        term,
        pool,
        (target) => target.label,
        MAX_TARGETS,
        (target) => target.alt,
      ).map((match) => menuItemFor(match.item));
    }
    // Sem tipo: os melhores de cada tipo, para a lista nascer variada. Sem
    // termo, um de cada tipo — assim `@` sozinho já mostra que classe, espécie,
    // antecedente e talento existem como alvo.
    const ranked = rankFuzzy(
      term,
      linkTargets,
      (target) => target.label,
      0,
      (target) => target.alt,
    );
    const cap = term.trim() === '' ? 1 : PER_KIND;
    const perKind = new Map<NoteTargetKind, number>();
    const picked: LinkTarget[] = [];
    for (const match of ranked) {
      const count = perKind.get(match.item.kind) ?? 0;
      if (count >= cap) continue;
      perKind.set(match.item.kind, count + 1);
      picked.push(match.item);
      if (picked.length >= MAX_TARGETS) break;
    }
    return picked.map(menuItemFor);
  });

  /** Tipo digitado no `@` (`@classe mago`), só para o título do menu. */
  const menuScope = $derived(
    menu && menu.trigger === '@' ? parseTargetQuery(menu.query).kind : null,
  );

  /** Item do menu para um alvo, com o ícone do tipo. */
  function menuItemFor(target: LinkTarget): MenuItem {
    return {
      id: `${target.kind}:${target.id}`,
      label: target.label,
      hint: target.hint,
      icon: kindIcon(target.kind),
      target,
    };
  }

  function pad(n: number): string {
    return n < 10 ? `0${n}` : String(n);
  }

  function todayKey(): string {
    const now = new Date();
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  }

  const dateLabel = $derived.by(() => {
    const [year, month, day] = date.split('-').map(Number);
    const weekday = WEEKDAYS[new Date(year, month - 1, day).getDay()];
    return `${weekday}, ${day} de ${MONTHS[month - 1]} de ${year}`;
  });

  const isToday = $derived(date === todayKey());

  function shiftDay(delta: number) {
    const [year, month, day] = date.split('-').map(Number);
    const next = new Date(year, month - 1, day + delta);
    store.setJournalDate(`${next.getFullYear()}-${pad(next.getMonth() + 1)}-${pad(next.getDate())}`);
  }

  // --- Autosave --------------------------------------------------------------

  function registerEditor(id: string, handle: NoteEditorHandle) {
    editors.set(id, handle);
  }

  function unregisterEditor(id: string) {
    editors.delete(id);
  }

  // Foca uma anotação ao abrir as Notas (`f`), trocar de dia ou criar uma nova.
  // O token também dispara o foco quando as Notas já estão abertas.
  $effect(() => {
    const token = store.journalFocusToken;
    const targetId = store.journalFocusEntryId;
    const date = store.journalDate;
    const entries = store.journalEntries;
    const notes = store.journalNotes;
    /** Grade à vista: o foco é de um card, não de um editor. */
    const grid = store.journalMode === 'notes' && !store.journalOpenNoteId;
    if (focused.token === token && focused.date === date) return;
    // Grade de notas: o foco vai para o card ativo (o último usado ou o
    // primeiro). É de onde o hjkl anda e o Enter abre a nota.
    if (grid) {
      const activeId = store.journalNoteActiveId ?? notes[0]?.id ?? null;
      const card = activeId
        ? listEl?.querySelector<HTMLElement>(`[data-note-id="${activeId}"]`)
        : null;
      if (!card) {
        // Sem nota (ou busca escondendo o card): o foco fica na coluna.
        if (notes.length > 0 || !listEl) return;
        focused = { token, date };
        listEl.focus();
        return;
      }
      focused = { token, date };
      store.journalNoteActiveId = activeId;
      card.focus();
      return;
    }
    const target = targetId
      ? (entries.find((e) => e.id === targetId) ?? notes.find((n) => n.id === targetId))
      : entries[0];
    // Aguarda as anotações em exibição serem carregadas.
    if (!target) return;
    // A nota solta não tem dia: só a anotação diária depende do dia em exibição.
    if (target.entry_date !== null && target.entry_date !== date) return;
    const handle = editors.get(target.id);
    if (!handle) return;
    focused = { token, date };
    handle.focus(true);
  });

  /** Cancela o autosave pendente da anotação/nota (o valor novo manda). */
  function clearTimer(id: string) {
    const pending = timers.get(id);
    if (pending) clearTimeout(pending);
    timers.delete(id);
  }

  function scheduleSave(entry: JournalEntry, value: string) {
    clearTimer(entry.id);
    timers.set(
      entry.id,
      setTimeout(() => {
        timers.delete(entry.id);
        void store.updateJournalEntry(entry.id, value);
      }, 600),
    );
  }

  function saveNow(entry: JournalEntry, value: string) {
    clearTimer(entry.id);
    // Sem mudança não há PATCH: o eco da resposta não pode mexer no que a nota
    // tem de bookmarks nem no foco de quem está lendo.
    if (value === entry.content) return;
    void store.updateJournalEntry(entry.id, value);
  }

  // --- Notas soltas (mesmo autosave, só que por nota) ------------------------

  function scheduleSaveNote(note: JournalEntry, value: string) {
    clearTimer(note.id);
    timers.set(
      note.id,
      setTimeout(() => {
        timers.delete(note.id);
        void store.updateJournalNote(note.id, { content: value });
      }, 600),
    );
  }

  function saveNoteNow(note: JournalEntry, value: string) {
    clearTimer(note.id);
    if (value === note.content) return;
    void store.updateJournalNote(note.id, { content: value });
  }

  /** O título é gravado ao sair do campo, como os demais campos da ficha. */
  function saveNoteTitle(note: JournalEntry, value: string) {
    const title = value.trim();
    if (title === note.title) return;
    void store.updateJournalNote(note.id, { title });
  }

  /** Apaga a nota depois de confirmar: o texto não tem desfazer. */
  function removeNote(note: JournalEntry) {
    const label = note.title.trim() || 'sem título';
    if (!confirm(`Apagar a nota "${label}"? Não dá para desfazer.`)) return;
    clearTimer(note.id);
    void store.deleteJournalNote(note.id);
  }

  // --- Convenção: 1ª linha = título; listas = checklist; resto = notas -------

  function parseCardNote(content: string): {
    title: string;
    notes: string;
    checklist: string[];
  } {
    const lines = content.split('\n');
    let title = '';
    let i = 0;
    for (; i < lines.length; i++) {
      if (lines[i].trim()) {
        title = stripBold(lines[i].trim());
        i++;
        break;
      }
    }
    const notes: string[] = [];
    const checklist: string[] = [];
    for (; i < lines.length; i++) {
      const numbered = lines[i].match(/^\s*\d+[.)]\s+(.+)$/);
      const bullet = lines[i].match(/^\s*[-*]\s+(?:\[[ xX]?\]\s*)?(.+)$/);
      if (numbered) checklist.push(numbered[1].trim());
      else if (bullet) checklist.push(bullet[1].trim());
      else notes.push(lines[i]);
    }
    return { title, notes: notes.join('\n').trim(), checklist };
  }

  /** Conteúdo atual do editor (o editor é a fonte da verdade, evita defasagem). */
  function currentContent(entry: JournalEntry): string {
    return editors.get(entry.id)?.getValue() ?? entry.content;
  }

  async function createCardFromContent(content: string) {
    const { title, notes, checklist } = parseCardNote(content);
    if (!title) return;
    await store.createCardFromNote({ title, notes, checklist });
  }

  /** Linha atual do cursor (quando não há seleção). */
  function createFromSelection(entry: JournalEntry) {
    const handle = editors.get(entry.id);
    if (!handle) return;
    const selection = handle.getSelection().trim();
    const title = selection || handle.getCurrentLine().trim();
    if (title) void store.createCardFromNote({ title });
  }

  /** Cria um card pai + um card filho para cada item de lista da anotação. */
  async function createFromChecklist(entry: JournalEntry) {
    const handle = editors.get(entry.id);
    const content = currentContent(entry);
    const { title, notes, checklist } = parseCardNote(content);
    if (!title || checklist.length === 0) return;
    await store.createCardWithChildren({ title, notes, children: checklist });
    // Marca os checkboxes `- [ ]` como enviados.
    const updated = content.replace(/^(\s*[-*]\s*)\[ \](\s+)/gm, '$1[x]$2');
    if (updated !== content) {
      handle?.setValue(updated);
      await store.updateJournalEntry(entry.id, updated);
    }
  }

  function migrateCard(cardId: string, projectId: string) {
    if (projectId) void store.updateTask(cardId, { project_id: projectId });
  }

  // --- Menu do editor: comandos "/" e vínculos "@" ------------------------

  /**
   * Abre/fecha o menu conforme o que está antes do cursor: `/` no começo da
   * linha (comandos) ou `@` seguido de texto sem espaço (vínculos).
   */
  function updateMenu(entryId: string, handle: NoteEditorHandle) {
    const context = handle.cursorContext();
    if (!context) {
      menu = null;
      return;
    }
    const { pos, lineStart, line, top, left } = context;

    const slash = line.match(/^\/(\w*)$/);
    const at = line.lastIndexOf('@');
    const atQuery = at === -1 ? null : line.slice(at);
    const mention = atQuery !== null && /^@[^@\s]*$/.test(atQuery) ? atQuery.slice(1) : null;

    const previous = menu?.trigger;
    if (slash) {
      menu = { entryId, trigger: '/', start: lineStart, end: pos, query: slash[1], top, left };
      menuIndex = 0;
      return;
    }
    if (mention !== null) {
      // Os alvos do `@` cruzam campanhas e catálogos: recarregam ao abrir.
      if (previous !== '@') void store.loadNoteTargets();
      menu = {
        entryId,
        trigger: '@',
        start: lineStart + at,
        end: pos,
        query: mention,
        top,
        left,
      };
      menuIndex = 0;
      return;
    }
    menu = null;
  }

  /** Grava o texto do editor na nota (“anotação do dia” ou “nota solta”). */
  async function saveContent(entryId: string, content: string) {
    const entry = store.journalEntries.find((candidate) => candidate.id === entryId);
    if (entry) {
      await store.updateJournalEntry(entryId, content);
      return;
    }
    const note = store.journalNotes.find((candidate) => candidate.id === entryId);
    if (note) await store.updateJournalNote(entryId, { content });
  }

  /**
   * Escolhe um item do menu: o comando entra no texto; o `@` vira um embutido
   * `![[card:…]]` na própria escrita e um vínculo da nota com o alvo.
   */
  async function applyMenuItem(entryId: string, item: MenuItem) {
    const current = menu;
    menu = null;
    const handle = editors.get(entryId);
    if (!current || !handle) return;

    if (item.target) {
      const target = item.target;
      const text = handle.getValue();
      const before = text.slice(0, current.start);
      const after = text.slice(current.end);
      const token = noteToken(target.kind, target.id, target.label);
      // O embutido é inline: entra onde estava o `@`, sem quebrar a linha. Só
      // entra um espaço quando a palavra em volta ficaria colada nele.
      const spaceBefore = before !== '' && !/\s$/.test(before) ? ' ' : '';
      const spaceAfter = after !== '' && !/^[\s.,;:!?)]/.test(after) ? ' ' : '';
      const next = handle.replaceRange(
        current.start,
        current.end,
        `${spaceBefore}${token}${spaceAfter}`,
      );
      clearTimer(entryId);
      await saveContent(entryId, next);
      // Vincular duas vezes o mesmo alvo não é erro, mas o banco só guarda uma
      // linha: o cliente nem tenta repetir.
      const linked = store
        .linksOfEntry(entryId)
        .some((link) => linkKind(link) === target.kind && linkTargetId(link) === target.id);
      if (!linked) await store.linkEntry(entryId, linkBodyFromTarget(target.kind, target.id));
      return;
    }

    // Negrito: o `/negrito` sai do texto e os marcadores entram no lugar dele,
    // em volta do que estiver selecionado (ou com o cursor no meio, para digitar).
    if (item.command === 'bold') {
      handle.replaceRange(current.start, current.end, '');
      const next = handle.wrapSelection('**', '**');
      clearTimer(entryId);
      await saveContent(entryId, next);
      return;
    }

    let inserted = '';
    if (item.command === 'checklist') inserted = '1. ';
    else if (item.command === 'data') {
      const [year, month, day] = store.journalDate.split('-');
      inserted = `${day}/${month}/${year}`;
    } else if (item.command === 'hora') {
      inserted = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    }

    const next = handle.replaceRange(current.start, current.end, inserted);
    clearTimer(entryId);
    await saveContent(entryId, next);
  }

  /** Menu aberto para este editor (a nota do dia ou a nota em tela cheia). */
  function menuFor(entryId: string): boolean {
    return !!menu && menu.entryId === entryId && menuItems.length > 0;
  }

  /** O editor do menu ainda está na tela? Trocar de nota ou de dia fecha o menu. */
  function editorVisible(entryId: string): boolean {
    if (mode === 'notes') return openNote?.id === entryId;
    return entries.some((entry) => entry.id === entryId);
  }

  function onEditorChange(entry: JournalEntry, value: string) {
    scheduleSave(entry, value);
    const handle = editors.get(entry.id);
    if (handle) updateMenu(entry.id, handle);
  }

  /** Texto da nota em tela cheia: autosave por nota, igual ao do dia. */
  function onNoteChange(note: JournalEntry, value: string) {
    scheduleSaveNote(note, value);
    const handle = editors.get(note.id);
    if (handle) updateMenu(note.id, handle);
  }

  /** Retorna `true` quando o menu tratou a tecla (o editor não deve agir). */
  function onKeydown(entryId: string, event: KeyboardEvent): boolean {
    const menuOpen = menuFor(entryId);
    if (event.key === 'Escape') {
      // Fecha o menu; fora dele, o editor tira o foco para liberar as teclas.
      if (!menuOpen) return false;
      menu = null;
      return true;
    }
    if (!menuOpen && onNoteKeys(entryId, event)) return true;
    if (!menuOpen) return false;
    if (event.key === 'ArrowDown') {
      menuIndex = (menuIndex + 1) % menuItems.length;
      return true;
    }
    if (event.key === 'ArrowUp') {
      menuIndex = (menuIndex - 1 + menuItems.length) % menuItems.length;
      return true;
    }
    if (event.key === 'Enter' || event.key === 'Tab') {
      if (menuItems[menuIndex]) void applyMenuItem(entryId, menuItems[menuIndex]);
      return true;
    }
    return false;
  }

  /** Alterna leitura/edição da nota aberta; voltar a editar leva o cursor ao
   * ponto do último clique em leitura. */
  function toggleReading() {
    const handle = openNote ? editors.get(openNote.id) : null;
    reading = !reading;
    if (!reading) handle?.focusAt();
  }

  /** Marca/desmarca a linha em que o leitor está. */
  function toggleBookmark() {
    const handle = openNote ? editors.get(openNote.id) : null;
    handle?.toggleBookmark();
    if (bookmarksOpen) refreshBookmarks();
  }

  /** Pula para o bookmark anterior/seguinte da nota aberta. */
  function jumpToBookmark(direction: 1 | -1) {
    const handle = openNote ? editors.get(openNote.id) : null;
    handle?.jumpBookmark(direction);
    if (bookmarksOpen) refreshBookmarks();
  }

  // --- Lista de bookmarks (o botão do meio da barra) ------------------------

  let bookmarksOpen = $state(false);
  let bookmarkMenu = $state<HTMLElement | null>(null);
  let bookmarkListEl = $state<HTMLElement | null>(null);
  /** Linha destacada na lista (teclado): `j/k`, setas, Home/End e Enter. */
  let bookmarkIndex = $state(0);
  /** Bookmarks com o trecho da linha, para escolher o destino no pulo. */
  let bookmarkRows = $state<{ pos: number; label: string; active: boolean }[]>([]);

  /** Texto da linha do bookmark com os embutidos trocados pelo título do alvo. */
  function bookmarkLabel(line: string): string {
    let text = '';
    let last = 0;
    for (const token of parseNoteTokens(line)) {
      text += line.slice(last, token.from);
      text += store.noteTargetTitle(token.kind, token.id, token.label);
      last = token.to;
    }
    text = stripBold((text + line.slice(last)).trim());
    return text || '(linha vazia)';
  }

  function refreshBookmarks() {
    const handle = openNote ? editors.get(openNote.id) : null;
    bookmarkRows = (handle?.bookmarkList() ?? []).map((row) => ({
      pos: row.pos,
      active: row.active,
      label: bookmarkLabel(row.line),
    }));
  }

  function toggleBookmarkMenu() {
    bookmarksOpen = !bookmarksOpen;
    if (!bookmarksOpen) return;
    refreshBookmarks();
    // Abre com o bookmark atual sob o destaque, para `j/k` partir dele.
    const current = bookmarkRows.findIndex((row) => row.active);
    bookmarkIndex = current === -1 ? 0 : current;
  }

  /** Anda na lista sem sair dela; para nas pontas. */
  function moveBookmark(delta: number) {
    if (bookmarkRows.length === 0) return;
    bookmarkIndex = Math.max(0, Math.min(bookmarkRows.length - 1, bookmarkIndex + delta));
  }

  /** Enter na lista: pula para a linha destacada. */
  function openBookmark() {
    const row = bookmarkRows[bookmarkIndex];
    if (row) pickBookmark(row.pos);
  }

  /** Escolhe um bookmark da lista: pula para a linha e fecha. */
  function pickBookmark(pos: number) {
    const handle = openNote ? editors.get(openNote.id) : null;
    bookmarksOpen = false;
    handle?.jumpBookmarkTo(pos);
  }

  /** Abre a nota: a lista de bookmarks de outra nota não vale mais. */
  $effect(() => {
    void openNote?.id;
    bookmarksOpen = false;
  });

  // Lista aberta: `Esc` fecha só ela, `j/k` (e setas) andam na lista, `Enter`
  // pula, e um clique fora também fecha.
  $effect(() => {
    if (!bookmarksOpen) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        bookmarksOpen = false;
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === 'j' || event.key === 'ArrowDown') {
        event.preventDefault();
        event.stopPropagation();
        moveBookmark(1);
        return;
      }
      if (event.key === 'k' || event.key === 'ArrowUp') {
        event.preventDefault();
        event.stopPropagation();
        moveBookmark(-1);
        return;
      }
      if (event.key === 'Home' || event.key === 'End') {
        event.preventDefault();
        event.stopPropagation();
        bookmarkIndex = event.key === 'Home' ? 0 : Math.max(0, bookmarkRows.length - 1);
        return;
      }
      if (event.key === 'Enter') {
        event.preventDefault();
        event.stopPropagation();
        openBookmark();
      }
    }
    function onDown(event: MouseEvent) {
      const target = event.target as Node | null;
      if (target && bookmarkMenu?.contains(target)) return;
      bookmarksOpen = false;
    }
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('mousedown', onDown, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('mousedown', onDown, true);
    };
  });

  // O destaque do teclado não pode sair da vista da lista.
  $effect(() => {
    if (!bookmarksOpen) return;
    const index = bookmarkIndex;
    bookmarkListEl
      ?.querySelectorAll<HTMLElement>('[data-bookmark-row]')
      [index]?.scrollIntoView({ block: 'nearest' });
  });

  /**
   * Atalhos da nota aberta em tela cheia: alternar leitura/edição, buscar, pular
   * de bookmark e, na leitura, rolar sem cursor.
   */
  function onNoteKeys(entryId: string, event: KeyboardEvent): boolean {
    if (mode !== 'notes' || openNote?.id !== entryId) return false;
    const handle = editors.get(entryId);
    if (!handle) return false;
    const mod = event.metaKey || event.ctrlKey;

    if (mod && !event.altKey && !event.shiftKey) {
      const key = event.key.toLowerCase();
      if (key === 'e') {
        toggleReading();
        return true;
      }
      if (key === 'f') {
        handle.openFind();
        return true;
      }
      if (key === 'd') {
        handle.toggleBookmark();
        return true;
      }
      if (key === 'b') {
        toggleBookmarkMenu();
        return true;
      }
    }

    // Saltos de bookmark: `Alt+J/K` (padrão do app) e `Alt+↓/↑`.
    if (event.altKey && !mod && !event.shiftKey) {
      if (event.key === 'j' || event.key === 'ArrowDown') {
        handle.jumpBookmark(1);
        return true;
      }
      if (event.key === 'k' || event.key === 'ArrowUp') {
        handle.jumpBookmark(-1);
        return true;
      }
    }

    if (!reading) return false;
    // Lista aberta com o teclado: as teclas são dela (o listener acima cuida).
    if (bookmarksOpen) return false;
    if (event.key === 'b' && !mod && !event.altKey) {
      toggleBookmarkMenu();
      return true;
    }
    if (event.key === '/') {
      handle.openFind();
      return true;
    }
    if (event.key === 'Enter') {
      toggleReading();
      return true;
    }
    // Leitura sem cursor: as teclas de escrita viram rolagem.
    if (event.key === 'j' || event.key === 'ArrowDown') {
      handle.scrollBy(3);
      return true;
    }
    if (event.key === 'k' || event.key === 'ArrowUp') {
      handle.scrollBy(-3);
      return true;
    }
    return false;
  }

  /**
   * Em leitura nada tem foco, então as teclas são ouvidas na janela. O listener
   * de captura roda antes dos atalhos globais: `/` é da nota, não da busca da
   * página.
   */
  $effect(() => {
    const note = openNote;
    if (!reading || mode !== 'notes' || !note) return;
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      // Campo de texto (a busca, o título) cuida das próprias teclas.
      if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) {
        return;
      }
      const handle = editors.get(note!.id);
      if (!handle) return;
      if (onNoteKeys(note!.id, event)) {
        event.preventDefault();
        event.stopPropagation();
      }
    }
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  });

  function onBlur(entry: JournalEntry, value: string) {
    saveNow(entry, value);
    setTimeout(() => {
      if (menu && menu.entryId === entry.id) menu = null;
    }, 150);
  }

  /** Saída do texto da nota em tela cheia (o menu fecha como no dia). */
  function onNoteBlur(note: JournalEntry, value: string) {
    saveNoteNow(note, value);
    setTimeout(() => {
      if (menu && menu.entryId === note.id) menu = null;
    }, 150);
  }

  /** Apaga a anotação do dia depois de confirmar. */
  function removeEntry(entry: JournalEntry) {
    if (!confirm('Remover esta anotação do dia? Não dá para desfazer.')) return;
    void store.deleteJournalEntry(entry.id);
  }

  /** Esc sai do campo: as teclas globais voltam a funcionar sem o mouse. */
  function blurOnEscape(event: KeyboardEvent) {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    (event.currentTarget as HTMLElement).blur();
  }

  /**
   * Resumo do card na grade: o texto da nota com os embutidos trocados pelo
   * título do alvo, então um card citado aparece na listagem (como no texto
   * renderizado da nota).
   */
  function excerpt(content: string): string {
    let text = '';
    let last = 0;
    for (const token of parseNoteTokens(content)) {
      text += content.slice(last, token.from);
      text += store.noteTargetTitle(token.kind, token.id, token.label);
      last = token.to;
    }
    text = stripBold((text + content.slice(last)).trim());
    if (!text) return 'Nota vazia.';
    return text.length > 600 ? `${text.slice(0, 600).trimEnd()}…` : text;
  }
</script>

<div class="journal">
  {#if mode === 'notes' && openNote}
    <!-- Nota aberta: ocupa a tela toda, sem as outras notas à vista. -->
    <section class="note-screen">
      <div class="note-bar">
        <button
          class="ghost back"
          title="Todas as notas (Esc)"
          onclick={() => store.closeNote()}
        >
          <span class="arrow">‹</span>
          Todas as notas
        </button>
        <!-- Título na mesma linha do voltar: é o cabeçalho da nota aberta. -->
        <input
          class="note-title"
          value={openNote.title}
          placeholder="Título (opcional)"
          aria-label="Título da nota"
          onblur={(event) => saveNoteTitle(openNote, event.currentTarget.value)}
          onkeydown={blurOnEscape}
        />
        <div class="note-tools">
          <div class="note-bookmarks" role="group" aria-label="Bookmarks da nota">
            <button
              class="ghost step"
              title="Bookmark anterior (Alt+K ou Alt+↑)"
              aria-label="Bookmark anterior"
              disabled={openBookmarks.length === 0}
              onclick={() => jumpToBookmark(-1)}
            >
              ‹
            </button>
            <div class="bookmark-menu" bind:this={bookmarkMenu}>
              <button
                class="ghost mark"
                title="Todos os bookmarks (Ctrl+B)"
                aria-label="Bookmarks da nota"
                aria-expanded={bookmarksOpen}
                onclick={toggleBookmarkMenu}
              >
                <Icon
                  name={openBookmarks.length > 0 ? 'bookmark-filled' : 'bookmark'}
                  size="0.9em"
                />
                <span class="count">{openBookmarks.length}</span>
              </button>
              {#if bookmarksOpen}
                <div
                  class="bookmark-list"
                  aria-label="Bookmarks da nota"
                  bind:this={bookmarkListEl}
                >
                  <div class="bookmark-head">
                    <small>Bookmarks</small>
                    <small class="keys">j/k · Enter · Alt+J/K</small>
                  </div>
                  {#each bookmarkRows as row, index (row.pos)}
                    <button
                      class="bookmark-row"
                      class:active={row.active}
                      class:selected={index === bookmarkIndex}
                      data-bookmark-row
                      aria-current={index === bookmarkIndex ? 'true' : undefined}
                      title={row.label}
                      onclick={() => pickBookmark(row.pos)}
                    >
                      <span class="dot"></span>
                      <span class="text">{row.label}</span>
                    </button>
                  {:else}
                    <p class="bookmark-empty">Nenhum ainda. Ctrl+D marca a linha.</p>
                  {/each}
                  <button class="bookmark-mark" onclick={toggleBookmark}>
                    <Icon name="plus" size="0.85em" />
                    Marcar a linha atual
                  </button>
                </div>
              {/if}
            </div>
            <button
              class="ghost step"
              title="Próximo bookmark (Alt+J ou Alt+↓)"
              aria-label="Próximo bookmark"
              disabled={openBookmarks.length === 0}
              onclick={() => jumpToBookmark(1)}
            >
              ›
            </button>
          </div>
          <button
            class="ghost"
            title={reading ? 'Editar a nota (Ctrl+E)' : 'Ler sem editar (Ctrl+E)'}
            aria-pressed={reading}
            onclick={toggleReading}
          >
            <Icon name={reading ? 'pencil' : 'eye'} size="0.9em" />
            {reading ? 'Editar' : 'Ler'}
          </button>
          <button class="ghost danger" title="Apagar nota" onclick={() => removeNote(openNote)}>
            ×
          </button>
        </div>
      </div>
      <article class="note-sheet">
        {#key openNote.id}
          <NoteEditor
            class="note-text"
            value={openNote.content}
            entryId={openNote.id}
            readonly={reading}
            bookmarks={openBookmarks.map((bookmark) => bookmark.pos)}
            onbookmarks={(positions) =>
              void store.saveBookmarks(
                openNote.id,
                positions.map((pos) => ({ pos })),
              )}
            placeholder="Escreva a nota…  Digite / para comandos e @ para vincular (ex.: @classe mago, @mago*classe)."
            ariaLabel="Texto da nota"
            onchange={(value) => onNoteChange(openNote, value)}
            onblur={(value) => onNoteBlur(openNote, value)}
            onkeydown={(event) => onKeydown(openNote.id, event)}
            onready={(handle) => registerEditor(openNote.id, handle)}
            ondestroy={() => unregisterEditor(openNote.id)}
          />
        {/key}
      </article>
    </section>
  {:else}
    <header>
      {#if mode === 'day'}
        <div class="head-left">
          <div class="nav">
            <button class="ghost" title="Dia anterior" onclick={() => shiftDay(-1)}>‹</button>
            <button class="ghost" title="Próximo dia" onclick={() => shiftDay(1)}>›</button>
          </div>
          <h2>{dateLabel}</h2>
        </div>
      {:else}
        <h2 class="section-title">Notas</h2>
      {/if}
      <div class="head-right">
        {#if !notesOnly}
          <div class="view-switch" role="group" aria-label="Modo das notas">
            <button
              class:active={mode === 'day'}
              aria-pressed={mode === 'day'}
              onclick={() => store.setJournalMode('day')}>Dia</button
            >
            <button
              class:active={mode === 'notes'}
              aria-pressed={mode === 'notes'}
              onclick={() => store.setJournalMode('notes')}>Notas</button
            >
          </div>
        {/if}
        {#if mode === 'day'}
          <button class="ghost" disabled={isToday} onclick={() => store.setJournalDate(todayKey())}>
            Hoje
          </button>
        {:else}
          <button class="primary" onclick={() => void store.newNote()}>
            <Icon name="plus" size="1em" />
            Nova nota
          </button>
        {/if}
      </div>
    </header>

    {#if mode === 'notes'}
      <!-- Grade com todas as notas: selecionar abre a nota em tela cheia. -->
      <section class="notes" bind:this={listEl} tabindex="-1">
        <div class="notes-tools">
          <input
            id="notes-search"
            class="search"
            data-search="page"
            placeholder="Buscar nota por título ou texto…"
            aria-label="Buscar nota"
            bind:value={noteQuery}
          />
          {#if noteQuery.trim()}
            <span class="count">{notesShown.length} de {notes.length}</span>
            <button class="ghost" onclick={() => (noteQuery = '')}>Limpar</button>
          {/if}
        </div>

        {#if notes.length === 0}
          <p class="empty">Nenhuma nota ainda. Crie a primeira.</p>
        {:else if notesShown.length === 0}
          <p class="empty">Nenhuma nota com "{noteQuery.trim()}".</p>
        {:else}
          <div class="notes-grid">
            {#each notesShown as note (note.id)}
              <button
                class="note-card"
                title="Abrir a nota"
                data-note-id={note.id}
                data-note-active={store.journalNoteActiveId === note.id ? '' : undefined}
                onclick={() => store.openNote(note.id)}
              >
                <span class="note-head">
                  <span class="note-title">{note.title.trim() || 'Sem título'}</span>
                </span>
                <span class="note-body">{excerpt(note.content)}</span>
              </button>
            {/each}
          </div>
        {/if}
      </section>
    {:else}
      <div class="columns">
      <section class="editor-col">
        {#each entries as entry (entry.id)}
          <article class="entry">
            <NoteEditor
              class="entry-note"
              value={entry.content}
              entryId={entry.id}
              ariaLabel="Anotação do dia {dateLabel}"
              onchange={(value) => onEditorChange(entry, value)}
              onblur={(value) => onBlur(entry, value)}
              onkeydown={(event) => onKeydown(entry.id, event)}
              onready={(handle) => registerEditor(entry.id, handle)}
              ondestroy={() => unregisterEditor(entry.id)}
            />
            <div class="entry-actions">
              <button class="ghost" onclick={() => createCardFromContent(currentContent(entry))}>
                <Icon name="card" size="1em" />
                Card
              </button>
              <button class="ghost" onclick={() => createFromSelection(entry)}>
                <Icon name="plus" size="1em" />
                Seleção
              </button>
              <button
                class="ghost"
                title="Cria um card pai com um card filho para cada item"
                onclick={() => createFromChecklist(entry)}
              >
                <Icon name="checklist" size="1em" />
                Itens
              </button>
              <div class="spacer"></div>
              <button
                class="ghost danger"
                title="Remover anotação"
                onclick={() => removeEntry(entry)}
              >
                ×
              </button>
            </div>
            <small class="entry-hint">Digite / para comandos e @ para vincular</small>
          </article>
        {:else}
          <p class="empty">Nenhuma anotação neste dia.</p>
        {/each}

        <button class="ghost add-note" onclick={() => void store.addJournalEntry()}>
          <Icon name="plus" size="1em" />
          Nova anotação
        </button>
      </section>

      <aside class="cards-col">
        <h3>Cards do dia ({cards.length})</h3>
        {#each cards as card (card.id)}
          <div class="card-row">
            <TaskCard task={card} />
            <label class="migrate">
              mover para
              <Select
                compact
                value=""
                placeholder="Projeto…"
                ariaLabel="Mover para projeto"
                options={[
                  { value: '', label: 'Projeto…' },
                  ...projects.map((project) => ({ value: project.id, label: project.name })),
                ]}
                onchange={(projectId) => migrateCard(card.id, String(projectId))}
              />
            </label>
          </div>
        {:else}
          <p class="empty">Nenhum card. Crie a partir das anotações.</p>
        {/each}
      </aside>
      </div>
    {/if}
  {/if}
</div>

{#if menu && menuItems.length > 0 && editorVisible(menu.entryId)}
  <div class="slash-menu" style="top: {menu.top}px; left: {menu.left}px">
    <small class="menu-title">
      {menu.trigger === '@'
        ? menuScope
          ? `Vincular · ${kindLabel(menuScope)}`
          : 'Vincular à nota'
        : 'Comandos'}
    </small>
    {#each menuItems as item, index (item.id)}
      <button
        class="slash-item"
        class:active={index === menuIndex}
        onclick={() => applyMenuItem(menu!.entryId, item)}
      >
        {#if item.icon}
          <span class="slash-icon"><Icon name={item.icon} size="0.95em" /></span>
        {/if}
        <span class="slash-label">{item.label}</span>
        {#if item.hint}<small class="slash-hint">{item.hint}</small>{/if}
      </button>
    {/each}
  </div>
{/if}

<style>
  .journal {
    display: flex;
    flex-direction: column;
    gap: 12px;
    height: 100%;
    min-height: 0;
  }

  /* Alinha o header ao mesmo grid de `.columns` para centralizar a data
     sobre a coluna de escrita, não sobre a tela inteira. */
  header {
    display: grid;
    grid-template-columns: 1fr 300px;
    align-items: center;
    gap: 16px;
  }

  .head-left {
    display: grid;
    grid-template-columns: 1fr auto 1fr;
    align-items: center;
  }

  .head-right {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 8px;
  }

  /* Alternador Dia/Notas: mesmo trilho do alternador de visões da Mesa. */
  .view-switch {
    display: flex;
    gap: 2px;
    padding: 2px;
    border: 1px solid var(--border);
    border-radius: 999px;
    background: var(--panel-2);
  }

  .view-switch button {
    --btn-bg: transparent;
    --btn-bg-hover: color-mix(in srgb, var(--text) 8%, transparent);
    --btn-border: transparent;
    --btn-fg: var(--muted);
    padding: 3px 10px;
    border-radius: 999px;
    font-size: 12px;
  }

  .view-switch button.active {
    --btn-bg: var(--panel);
    --btn-fg: var(--text);
    --btn-border: var(--border);
  }

  header h2 {
    margin: 0;
    font-size: 18px;
    text-transform: capitalize;
    text-align: center;
  }

  /* Sem navegação de data, o título fica alinhado à coluna de escrita. */
  header h2.section-title {
    text-align: left;
  }

  .nav {
    display: flex;
    gap: 6px;
  }

  .columns {
    display: grid;
    grid-template-columns: 1fr 300px;
    gap: 16px;
    flex: 1;
    min-height: 0;
  }

  .editor-col {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 12px;
    min-height: 0;
    overflow-y: auto;
  }

  .entry {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  /* --- Grade das notas --- */

  .notes {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 10px;
    min-height: 0;
    overflow-y: auto;
  }

  .notes-tools {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .notes-tools .search {
    max-width: 340px;
  }

  .count {
    color: var(--muted);
    font-size: 12px;
  }

  .notes-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
    gap: 10px;
    align-items: stretch;
  }

  .note-card {
    --btn-bg: var(--panel);
    --btn-bg-hover: var(--panel-2);
    --btn-border: var(--border);
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-height: 150px;
    padding: 14px;
    white-space: normal;
    font-weight: 400;
    text-align: left;
  }

  .note-head {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .note-card .note-title {
    color: var(--text);
    font-size: 13px;
    font-weight: 600;
  }

  .note-body {
    display: -webkit-box;
    flex: 1;
    overflow: hidden;
    color: var(--muted);
    font-size: 12px;
    line-height: 1.5;
    white-space: pre-wrap;
    line-clamp: 8;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 8;
  }

  /* --- Nota aberta: tela cheia, coluna centralizada --- */

  .note-screen {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 12px;
    min-height: 0;
  }

  /* A barra fica na mesma coluna do texto: o título alinha com as bordas da nota. */
  .note-bar {
    display: grid;
    grid-template-columns: 1fr minmax(0, 880px) 1fr;
    align-items: center;
    gap: 8px;
  }

  .note-bar .back {
    display: inline-flex;
    flex: none;
    align-items: center;
    justify-self: start;
    gap: 4px;
    font-size: 12px;
  }

  .note-bar .danger {
    justify-self: end;
  }

  /* Modo leitura/edição e apagar: alinhados à direita, na coluna do botão de voltar. */
  .note-tools {
    display: flex;
    justify-self: end;
    align-items: center;
    gap: 4px;
  }

  .note-tools .ghost {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: 12px;
  }

  .note-bookmarks {
    display: flex;
    align-items: center;
    gap: 1px;
  }

  /* Botão do meio: abre a lista de bookmarks logo abaixo dele. */
  .bookmark-menu {
    position: relative;
  }

  .bookmark-list {
    position: absolute;
    top: calc(100% + 6px);
    right: -6px;
    z-index: 30;
    display: flex;
    flex-direction: column;
    width: 360px;
    max-height: 46vh;
    overflow-y: auto;
    padding: 4px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--panel);
    box-shadow: 0 12px 40px rgba(0, 0, 0, 0.5);
  }

  .bookmark-head {
    display: flex;
    justify-content: space-between;
    gap: 8px;
    padding: 2px 6px 4px;
  }

  .bookmark-head small {
    color: var(--muted);
    font-size: 10px;
  }

  .bookmark-row {
    display: flex;
    align-items: flex-start;
    gap: 7px;
    width: 100%;
    padding: 5px 6px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--text);
    font: inherit;
    font-size: 12px;
    text-align: left;
    cursor: pointer;
  }

  .bookmark-row:hover {
    background: var(--panel-2);
  }

  .bookmark-row.active {
    background: var(--accent-soft);
  }

  /* Linha do destaque do teclado (j/k): mais forte que a do bookmark atual. */
  .bookmark-row.selected {
    background: color-mix(in srgb, var(--accent) 26%, transparent);
    box-shadow: inset 2px 0 var(--accent);
  }

  .bookmark-row .dot {
    flex: none;
    width: 6px;
    height: 6px;
    margin-top: 5px;
    border-radius: 50%;
    background: color-mix(in srgb, var(--accent) 55%, transparent);
  }

  .bookmark-row.active .dot {
    background: var(--accent);
  }

  /* O trecho da linha aparece inteiro, quebrado em até duas linhas. */
  .bookmark-row .text {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow: hidden;
    line-height: 1.35;
  }

  .bookmark-empty {
    margin: 0;
    padding: 6px;
    color: var(--muted);
    font-size: 12px;
  }

  .bookmark-mark {
    display: flex;
    align-items: center;
    gap: 5px;
    margin-top: 2px;
    padding: 6px;
    border: 0;
    border-top: 1px solid var(--border);
    background: transparent;
    color: var(--muted);
    font: inherit;
    font-size: 12px;
    text-align: left;
    cursor: pointer;
  }

  .bookmark-mark:hover {
    color: var(--text);
  }

  .note-bookmarks .step {
    padding: 0 4px;
    font-size: 15px;
    line-height: 1;
  }

  .note-bookmarks .mark .count {
    min-width: 10px;
    color: var(--muted);
    font-size: 11px;
    text-align: right;
  }

  .note-bookmarks .ghost:disabled {
    opacity: 0.4;
    cursor: default;
  }

  .note-bar .arrow {
    font-size: 16px;
    line-height: 1;
  }

  /* O título ocupa o meio da barra, na altura do botão de voltar. */
  .note-bar input.note-title {
    width: 100%;
    min-width: 0;
    font-size: 18px;
    font-weight: 600;
    border-color: transparent;
    background: transparent;
    padding: 2px 4px;
  }

  .note-bar input.note-title:focus {
    border-color: var(--border);
    background: var(--panel-2);
  }

  .note-sheet {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 10px;
    width: 100%;
    max-width: 880px;
    margin: 0 auto;
    min-height: 0;
  }

  /* O editor é um componente: as classes passadas viram o root dele. */
  :global(.note-text) {
    display: flex;
    flex: 1;
    min-height: 45vh;
  }

  :global(.note-text .cm-editor) {
    flex: 1;
    height: auto;
  }

  /* Caderno: teto maior que o padrão, porque a anotação é o texto principal. */
  :global(.entry-note) {
    min-height: 160px;
  }

  :global(.entry-note .cm-editor) {
    height: auto;
  }

  :global(.entry-note .cm-content) {
    min-height: 144px;
  }

  :global(.entry-note .cm-scroller) {
    max-height: min(60vh, 520px);
    overflow-y: auto;
  }

  .entry-hint {
    align-self: flex-end;
    color: var(--muted);
    font-size: 10px;
  }

  .entry-actions {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .entry-actions button,
  .add-note {
    display: inline-flex;
    align-items: center;
    gap: 5px;
  }

  .entry-actions .spacer {
    flex: 1;
  }

  .add-note {
    align-self: flex-start;
  }

  .cards-col {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-height: 0;
    overflow-y: auto;
    padding-left: 16px;
    border-left: 1px solid var(--border);
  }

  .cards-col h3 {
    margin: 0;
    font-size: 13px;
    color: var(--muted);
  }

  .card-row {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .migrate {
    display: flex;
    align-items: center;
    gap: 6px;
    color: var(--muted);
    font-size: 11px;
  }

  .empty {
    color: var(--muted);
    font-size: 13px;
  }

  /* Vínculos agora são embutidos no texto; não há mais chips abaixo. */
  .slash-menu {
    position: fixed;
    z-index: 2000;
    min-width: 280px;
    max-width: 420px;
    max-height: 320px;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    padding: 4px;
    border: 1px solid var(--border);
    border-radius: 10px;
    background: var(--panel);
    box-shadow: 0 12px 40px rgba(0, 0, 0, 0.5);
  }

  .menu-title {
    padding: 4px 8px 2px;
    color: var(--muted);
    font-size: 10px;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }

  /* Ícone do tipo, o nome e, à direita, o tipo com o dado extra. */
  .slash-item {
    display: flex;
    align-items: center;
    gap: 7px;
    padding: 6px 8px;
    background: transparent;
    border: none;
    border-radius: 7px;
    text-align: left;
  }

  .slash-item.active {
    background: var(--accent-soft);
  }

  .slash-icon {
    display: inline-flex;
    flex: none;
    color: var(--muted);
  }

  .slash-label {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .slash-hint {
    flex: none;
    color: var(--muted);
    font-size: 11px;
  }
</style>
