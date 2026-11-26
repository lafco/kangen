<script lang="ts">
  import { store } from '../store.svelte.js';
  import { MESA_SEARCH_IDS, MESA_TAB_GROUPS, nextMesaTab } from '../mesa.js';
  import { ESCAPE, escapeLayer } from '../escape';
  import type { MesaView } from '../types';
  import CommandPalette from './CommandPalette.svelte';

  let paletteOpen = $state(false);

  /**
   * Abas da Mesa que dividem uma tecla: a tecla foca o grupo e alterna as abas
   * dentro dele, na ordem da lista.
   */
  const MESA_GROUPS = Object.fromEntries(
    MESA_TAB_GROUPS.filter((group) => group.key && group.tabs.length > 1).map((group) => [
      group.key,
      group.tabs.map((tab) => tab.id),
    ]),
  ) as Record<string, MesaView[]>;

  /** Abas da Mesa sem par: a tecla foca a aba direto. */
  const MESA_TABS = Object.fromEntries(
    MESA_TAB_GROUPS.filter((group) => group.key && group.tabs.length === 1).map((group) => [
      group.key,
      group.tabs[0].id,
    ]),
  ) as Record<string, MesaView>;

  type HelpItem = [string, string];
  type HelpGroup = { title: string; items: HelpItem[] };

  /** Atalhos da Agenda: só existe fora do RPG (módulo pessoal). */
  const AGENDA_GROUP: HelpGroup = {
    title: 'Agenda',
    items: [
      ['j / k', 'Card seguinte / anterior no dia'],
      ['h / l', 'Dia anterior / seguinte'],
      ['Enter', 'Abrir'],
      ['x', 'Concluir / reabrir'],
    ],
  };

  /** Atalhos da Mesa: só existem no perfil do RPG. */
  const MESA_HELP_GROUP: HelpGroup = {
    title: 'Mesa (RPG)',
    items: [
      ['h / l', 'Item à esquerda / direita na lista'],
      ['j / k', 'Item abaixo / acima'],
      ['Enter', 'Abrir o item focado'],
      ['[ / ]', 'Aba anterior / seguinte'],
      ['d', 'PCs e NPCs (alterna)'],
      ['e', 'Encontros'],
      ['s', 'Sessões'],
      ['z', 'Itens, Magias e Bestiário (alterna)'],
      ['n', 'Novo item da aba'],
      ['/', 'Buscar na aba (Enter foca o 1o resultado)'],
      ['Esc', 'Sair da busca'],
      ['Ctrl+K', 'Busca global da campanha'],
    ],
  };

  const CANVAS_GROUP: HelpGroup = {
    title: 'Canvas',
    items: [
      ['C', 'Abrir o Canvas'],
      ['H / W / E', 'Mão / Lápis (write) / Borracha'],
      ['V', 'Vincular nó sob o cursor (mão)'],
      ['N', 'Adicionar nota'],
      ['G', 'Adicionar card'],
      ['+ / −', 'Zoom'],
      ['0', 'Restaurar zoom'],
      ['Del', 'Remover seleção'],
      ['Esc', 'Cancelar / fechar'],
    ],
  };

  const CHECKLIST_GROUP: HelpGroup = {
    title: 'Checklist aberto (t)',
    items: [
      ['j / k', 'Item seguinte / anterior'],
      ['a', 'Novo item'],
      ['x', 'Marcar / desmarcar item'],
      ['Esc / t', 'Fechar checklist'],
    ],
  };

  /** Atalhos das Notas: no RPG o `f` é só a grade, sem a última nota. */
  function notesGroup(rpg: boolean): HelpGroup {
    return {
      title: 'Notas',
      items: [
        ['j / k', 'Nota abaixo / acima na grade'],
        ['h / l', 'Nota à esquerda / direita'],
        ['Enter', 'Abrir a nota focada'],
        ['n', 'Nova nota'],
        ['/', 'Comandos (/checklist, /data, /hora); em leitura, buscar na nota'],
        ['@', 'Vincular card (no RPG, também ficha, monstro, magia ou item)'],
        ['Ctrl+F', 'Buscar na nota'],
        ['Ctrl+E', 'Ler / editar a nota aberta'],
        ['Ctrl+D', 'Marcar ou desmarcar bookmark'],
        ['Ctrl+B', 'Lista de bookmarks (j/k e Enter, ou clique)'],
        ['Alt+J / Alt+K', 'Bookmark seguinte / anterior (também Alt+↓ / Alt+↑)'],
        ['f', rpg ? 'Grade de notas' : 'Última nota / grade'],
        ['Esc', 'Sair do campo; na grade, voltar para a lista'],
      ],
    };
  }

  const MODAL_GROUP: HelpGroup = {
    title: 'Modal e compositores',
    items: [
      ['Enter', 'Próximo campo / confirmar'],
      ['Ctrl+Enter', 'Campo anterior (modal)'],
      ['Shift+Enter', 'Quebra de linha'],
      ['Esc', 'Fechar / salvar e fechar'],
    ],
  };

  /**
   * Layout do modal em 2 colunas x 2 linhas; o canto inferior direito empilha
   * os grupos menores. Só entram os atalhos do perfil em exibição: fora do RPG
   * não há Mesa, e no RPG não há Agenda nem Plantas.
   */
  function helpCells(rpg: boolean): HelpGroup[][] {
    const global: HelpGroup = {
      title: 'Global',
      items: [
        ['Ctrl+K', 'Command palette'],
        ['?', 'Ajuda'],
        ['/', 'Buscar (no board, termo/coluna filtra a coluna)'],
        ['b', rpg ? 'Campanha: primeira / próxima' : 'Visão Board'],
        ['c', 'Canvas'],
        ...(rpg ? [] : ([['a', 'Visão Agenda'], ['p', 'Plantas']] as HelpItem[])),
        ['f', rpg ? 'Notas: grade de notas' : 'Notas: última nota / grade'],
        ['n', 'Nova tarefa / anotação'],
        ['J / K', 'Projeto seguinte / anterior'],
        ['Ctrl+Z', 'Desfazer remoção'],
      ],
    };

    const card: HelpGroup = {
      title: 'Card selecionado',
      items: [
        ['j / k', 'Próximo / anterior'],
        ['h / l', 'Coluna anterior / próxima'],
        ['Enter', 'Abrir'],
        // Card de campanha não se conclui: o acervo não tem coluna Done.
        ...(rpg ? [] : ([['x', 'Concluir / reabrir']] as HelpItem[])),
        ['t', 'Checklist'],
        ['[ / ]', 'Seção anterior / próxima'],
        ['Delete', 'Remover'],
      ],
    };

    return [
      [global],
      rpg ? [card] : [card, AGENDA_GROUP],
      [CANVAS_GROUP],
      rpg
        ? [CHECKLIST_GROUP, notesGroup(true), MESA_HELP_GROUP, MODAL_GROUP]
        : [CHECKLIST_GROUP, notesGroup(false), MODAL_GROUP],
    ];
  }

  const cells = $derived(helpCells(store.profile === 'dnd'));

  function isTyping(target: EventTarget | null): boolean {
    const el = target as HTMLElement | null;
    if (!el) return false;
    if (el.isContentEditable) return true;
    const tag = el.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
  }

  /**
   * Campo de busca da página (o que o `/` foca). Marcado com `data-search`:
   * as buscas dentro de modais e paletas têm o `Esc` próprio e não entram aqui.
   */
  function isPageSearch(target: EventTarget | null): target is HTMLInputElement {
    const el = target as HTMLInputElement | null;
    return !!el && el.tagName === 'INPUT' && el.dataset.search === 'page';
  }

  /** Colunas do board na ordem exibida: Inbox primeiro, depois as seções. */
  function columns(): (string | null)[] {
    const pid = store.selectedProjectId;
    if (!pid) return [];
    return [null, ...store.sectionsFor(pid).map((s) => s.id)];
  }

  function scrollToSelected(): void {
    const id = store.selectedTaskId;
    if (!id) return;
    document
      .querySelector(`[data-task-id="${id}"]`)
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  /** Navega no board: `dCol` troca de coluna, `dRow` move dentro da coluna. */
  function navigateBoard(dCol: number, dRow: number): void {
    const cols = columns();
    const colTasks = cols.map((c) => store.tasksInSection(c));
    let col = cols.findIndex((_, i) => colTasks[i].some((t) => t.id === store.selectedTaskId));

    if (col === -1) {
      const first = colTasks.findIndex((list) => list.length > 0);
      if (first === -1) return;
      store.selectTask(colTasks[first][0].id);
      scrollToSelected();
      return;
    }

    let row = colTasks[col].findIndex((t) => t.id === store.selectedTaskId);

    if (dCol !== 0) {
      let nc = col + dCol;
      while (nc >= 0 && nc < cols.length && colTasks[nc].length === 0) nc += dCol;
      if (nc < 0 || nc >= cols.length) return;
      col = nc;
      row = Math.min(row, colTasks[col].length - 1);
    }
    if (dRow !== 0) {
      const nr = row + dRow;
      if (nr < 0 || nr >= colTasks[col].length) return;
      row = nr;
    }

    store.selectTask(colTasks[col][row].id);
    scrollToSelected();
  }

  /**
   * Cards renderizados na agenda, agrupados por dia (coluna) na ordem visual.
   * A navegação parte do DOM para respeitar o período exibido e os fins de
   * semana ocultos, em vez de percorrer datas fora do grid.
   */
  function calendarColumns(): HTMLElement[][] {
    return Array.from(
      document.querySelectorAll<HTMLElement>('.calendar .grid > .day[data-day]'),
    ).map((day) => Array.from(day.querySelectorAll<HTMLElement>('[data-task-id]')));
  }

  function selectCalendarCard(card: HTMLElement | undefined): void {
    const id = card?.dataset.taskId;
    if (id) store.selectTask(id);
  }

  /**
   * Navega na agenda como um grid: `dCol` troca de dia (coluna) e `dRow`
   * percorre os cards daquele dia. Ao andar de lado, dias sem cards são pulados.
   */
  function navigateCalendar(dRow: number, dCol: number): void {
    const columns = calendarColumns();
    if (columns.length === 0) return;

    let col = columns.findIndex((cards) =>
      cards.some((card) => card.dataset.taskId === store.selectedTaskId),
    );

    // Sem seleção (ou seleção fora do período visível): começa no primeiro card.
    if (col === -1) {
      const first = columns.findIndex((cards) => cards.length > 0);
      if (first === -1) return;
      selectCalendarCard(columns[first][0]);
      return;
    }

    let row = columns[col].findIndex(
      (card) => card.dataset.taskId === store.selectedTaskId,
    );

    if (dCol !== 0) {
      let nextCol = col + dCol;
      while (nextCol >= 0 && nextCol < columns.length && columns[nextCol].length === 0) {
        nextCol += dCol;
      }
      if (nextCol < 0 || nextCol >= columns.length) return;
      col = nextCol;
      row = Math.min(row, columns[col].length - 1);
    }

    if (dRow !== 0) {
      const nextRow = row + dRow;
      if (nextRow < 0 || nextRow >= columns[col].length) return;
      row = nextRow;
    }

    selectCalendarCard(columns[col][row]);
  }

  function navigate(dRow: number, dCol: number): void {
    if (store.showGlobalCalendar) {
      navigateCalendar(dRow, dCol);
      return;
    }
    if (store.showJournal || store.showCanvas || store.showPlantas) return;
    if (!store.selectedProjectId) return;
    if (store.view === 'calendar') navigateCalendar(dRow, dCol);
    else navigateBoard(dCol, dRow);
  }

  /** Itens da aba da Mesa, na ordem do DOM (já filtrados pela busca da aba). */
  function mesaItems(): HTMLElement[] {
    return Array.from(document.querySelectorAll<HTMLElement>('[data-mesa-item]'));
  }

  /**
   * Itens da aba agrupados em linhas visuais, cada linha da esquerda para a
   * direita. A posição na tela é o que vale: as abas de grade (fichas, cards,
   * notas) quebram em colunas conforme a largura, então a ordem do DOM não diz
   * quem está ao lado de quem.
   */
  function gridRows(items: HTMLElement[]): HTMLElement[][] {
    const rows: { top: number; items: HTMLElement[] }[] = [];
    for (const item of items) {
      const top = item.getBoundingClientRect().top;
      const row = rows.find((candidate) => Math.abs(candidate.top - top) < 8);
      if (row) row.items.push(item);
      else rows.push({ top, items: [item] });
    }
    return rows
      .sort((a, b) => a.top - b.top)
      .map((row) =>
        row.items.sort(
          (a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left,
        ),
      );
  }

  /** Item focado na aba, se ele ainda estiver na lista em exibição. */
  function mesaActiveItem(): HTMLElement | null {
    const id = store.mesaActiveId;
    if (!id) return null;
    return mesaItems().find((item) => item.dataset.mesaItem === id) ?? null;
  }

  /** Foca um item da aba e rola a Mesa até ele. */
  function focusMesaItem(item: HTMLElement | undefined): void {
    if (!item) return;
    store.mesaActiveId = item.dataset.mesaItem ?? null;
    item.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  /**
   * Anda na lista da aba: `h`/`l` trocam de coluna na mesma linha e `j`/`k`
   * descem/sobem mantendo a coluna (na linha de baixo mais curta, cai no último
   * item dela). Sem seleção, começa no primeiro item.
   */
  function navigateMesa(dCol: number, dRow: number): void {
    const rows = gridRows(mesaItems());
    if (rows.length === 0) return;
    const active = mesaActiveItem();
    const row = active
      ? rows.findIndex((items) => items.includes(active))
      : -1;
    if (row === -1) {
      focusMesaItem(rows[0][0]);
      return;
    }
    const col = rows[row].indexOf(active as HTMLElement);
    if (dCol !== 0) {
      focusMesaItem(rows[row][col + dCol]);
      return;
    }
    const next = rows[row + dRow];
    if (!next) return;
    focusMesaItem(next[Math.min(col, next.length - 1)]);
  }

  /** Sai da busca da aba com o primeiro resultado focado. */
  function focusFirstMesaItem(): void {
    focusMesaItem(gridRows(mesaItems())[0]?.[0]);
  }

  /**
   * Abre o item focado. Sessão não tem modal: o Enter põe o cursor no título,
   * direto na edição. O resto é botão e recebe o clique; card do acervo abre
   * como no duplo clique, que é o gesto dele.
   */
  function openMesaItem(): void {
    const item = mesaActiveItem();
    if (!item) return;
    const focus = item.dataset.mesaFocus;
    if (focus) {
      item.querySelector<HTMLElement>(focus)?.focus();
      return;
    }
    if (item instanceof HTMLButtonElement) item.click();
    else item.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
  }

  /** Menu do `Select` aberto: ele é que cuida das teclas enquanto está aberto. */
  function selectMenuOpen(): boolean {
    return document.querySelector('.select .menu') !== null;
  }

  /** Notas da grade da visão Notas, na ordem do DOM (já filtradas pela busca). */
  function noteItems(): HTMLElement[] {
    return Array.from(document.querySelectorAll<HTMLElement>('[data-note-id]'));
  }

  /** Grade de notas à vista: nenhuma nota aberta em tela cheia. */
  function notesGrid(): boolean {
    return store.showJournal && store.journalMode === 'notes' && !store.journalOpenNoteId;
  }

  /** Foca um card da grade de notas e rola até ele. */
  function focusNoteItem(item: HTMLElement | undefined): void {
    if (!item) return;
    store.journalNoteActiveId = item.dataset.noteId ?? null;
    // O foco do DOM acompanha a seleção: sem isto o contorno do navegador
    // ficava no card anterior enquanto só o realce da grade andava.
    item.focus({ preventScroll: true });
    item.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  /** Anda na grade de notas: a mesma regra de linhas/colunas da Mesa. */
  function navigateNotes(dCol: number, dRow: number): void {
    const items = noteItems();
    const rows = gridRows(items);
    if (rows.length === 0) return;
    const active = items.find((item) => item.dataset.noteId === store.journalNoteActiveId);
    const row = active ? rows.findIndex((line) => line.includes(active)) : -1;
    if (row === -1) {
      focusNoteItem(rows[0][0]);
      return;
    }
    const col = rows[row].indexOf(active as HTMLElement);
    if (dCol !== 0) {
      focusNoteItem(rows[row][col + dCol]);
      return;
    }
    const next = rows[row + dRow];
    if (!next) return;
    focusNoteItem(next[Math.min(col, next.length - 1)]);
  }

  /** Abre a nota focada na grade (Enter). */
  function openActiveNote(): void {
    if (store.journalNoteActiveId) store.openNote(store.journalNoteActiveId);
  }

  /** Troca de aba na Mesa pela ordem visual (com ciclo). */
  function switchMesaTab(direction: number): void {
    store.setMesaView(nextMesaTab(store.mesaView, direction));
  }

  function selectedTask() {
    return (
      store.tasks.find((t) => t.id === store.selectedTaskId) ??
      store.visibleCalendarTasks.find((t) => t.id === store.selectedTaskId) ??
      null
    );
  }

  function deleteSelected(): void {
    const task = selectedTask();
    if (task) store.deleteTask(task.id);
  }

  /** Move o card selecionado para a seção vizinha (fim dela). */
  function moveSelectedSection(direction: number): void {
    const task = selectedTask();
    if (!task) return;
    const cols = columns();
    const col = cols.findIndex((_, i) =>
      store.tasksInSection(cols[i]).some((t) => t.id === task.id),
    );
    const target = col + direction;
    if (col === -1 || target < 0 || target >= cols.length) return;
    store.moveTaskBefore(task.id, cols[target], null);
  }

  /** Campo de busca de cada aba (Itens, Magias e Bestiário têm o próprio). */
  function focusSearch(): void {
    // Na Mesa a busca é a da aba em exibição (Itens, Magias e Bestiário têm a própria).
    if (store.showMesa) {
      const id = MESA_SEARCH_IDS[store.mesaView] ?? 'mesa-search';
      document.getElementById(id)?.focus();
      return;
    }
    // Nas Notas a busca é a da grade; na nota aberta não há o que buscar.
    if (store.showJournal) {
      if (notesGrid()) document.getElementById('notes-search')?.focus();
      return;
    }
    if (
      store.showGlobalCalendar ||
      store.showCanvas ||
      store.showPlantas ||
      store.view !== 'board' ||
      store.selectedProject?.is_journal
    ) {
      store.goToBoard();
      setTimeout(() => document.getElementById('task-search')?.focus(), 0);
    } else {
      document.getElementById('task-search')?.focus();
    }
  }

  /**
   * Alterna entre os projetos com J/K (com ciclo), saindo de Agenda/Notas. O
   * projeto interno da Mesa fica fora: o board dele não existe (só as abas).
   */
  function switchProject(dir: number): void {
    const projects = store.visibleProjects.filter((p) => !p.is_journal && !p.is_mesa);
    if (projects.length === 0) return;
    const current = projects.findIndex((p) => p.id === store.selectedProjectId);
    const index =
      current === -1
        ? dir > 0
          ? 0
          : projects.length - 1
        : (current + dir + projects.length) % projects.length;
    store.showGlobalCalendar = false;
    store.showJournal = false;
    store.showCanvas = false;
    void store.selectProject(projects[index].id);
  }

  function onKeydown(event: KeyboardEvent): void {
    // Command palette: Ctrl/Cmd+K (funciona mesmo digitando).
    if ((event.metaKey || event.ctrlKey) && (event.key === 'k' || event.key === 'K')) {
      event.preventDefault();
      paletteOpen = !paletteOpen;
      return;
    }
    // Desfazer a última remoção de card: Ctrl/Cmd+Z (fora de campos de texto,
    // onde o navegador cuida do desfazer nativo).
    if ((event.metaKey || event.ctrlKey) && !event.shiftKey && event.key.toLowerCase() === 'z') {
      if (!isTyping(event.target) && store.pendingDeletions.length > 0) {
        event.preventDefault();
        const last = store.pendingDeletions[store.pendingDeletions.length - 1];
        store.undoPending(last.key);
      }
      return;
    }
    if (paletteOpen) return;
    // Na busca da aba da Mesa: Enter sai do campo com o primeiro resultado
    // focado e as setas andam pela lista sem tirar o foco de onde se digita.
    if (store.showMesa && isPageSearch(event.target)) {
      if (event.key === 'Enter') {
        event.preventDefault();
        event.target.blur();
        if (!mesaActiveItem()) focusFirstMesaItem();
        return;
      }
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        navigateMesa(0, event.key === 'ArrowDown' ? 1 : -1);
        return;
      }
    }
    // Na busca das Notas a grade anda e abre sem tirar o foco do campo.
    if (notesGrid() && isPageSearch(event.target)) {
      if (event.key === 'Enter') {
        event.preventDefault();
        openActiveNote();
        return;
      }
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        navigateNotes(0, event.key === 'ArrowDown' ? 1 : -1);
        return;
      }
    }
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    // O modal de edição tem os próprios atalhos.
    if (store.editingTaskId) return;
    // A ficha aberta na Mesa também.
    if (store.editingCharacterId) return;
    // O balão de checklist aberto tem os próprios atalhos (j/k, `a`, ...).
    if (store.checklistTaskId) return;
    // O menu de um `Select` aberto responde às setas e ao Enter sozinho.
    if (selectMenuOpen()) return;
    if (isTyping(event.target)) return;

    switch (event.key) {
      case '?':
        event.preventDefault();
        store.helpOpen = !store.helpOpen;
        break;
      case '/':
        event.preventDefault();
        focusSearch();
        break;
      case 'b':
        event.preventDefault();
        store.goToBoard();
        break;
      case 'a':
        // A Agenda não existe no RPG: a tecla só vale fora do perfil dnd.
        if (store.profile === 'dnd') break;
        event.preventDefault();
        store.openGlobalCalendar();
        break;
      case 'c':
        event.preventDefault();
        void store.openCanvas();
        break;
      case 'd':
        // O `d` é o grupo PCs/NPCs, que só existe no RPG.
        if (store.profile !== 'dnd') break;
        event.preventDefault();
        void store.focusMesaTabs(MESA_GROUPS.d);
        break;
      case 'p':
        // Fora do RPG o `p` é a visão Plantas.
        if (store.profile === 'dnd') break;
        event.preventDefault();
        void store.openPlantas();
        break;
      case 'z':
        // No RPG o `z` é o grupo Itens/Magias/Bestiário; fora dele não há nada aqui.
        if (store.profile !== 'dnd') break;
        event.preventDefault();
        void store.focusMesaTabs(MESA_GROUPS.z);
        break;
      case 'e':
      case 's': {
        // O Canvas usa `e` (borracha): lá a tecla fica com ele.
        if (store.profile !== 'dnd' || store.showCanvas) break;
        const view = MESA_TABS[event.key];
        if (!view) break;
        event.preventDefault();
        void store.focusMesaTabs([view]);
        break;
      }
      case 'f':
        event.preventDefault();
        // Nas Notas alterna a última nota aberta e a grade, em qualquer perfil.
        store.toggleNotes();
        break;
      case 'n':
        if (store.showCanvas) break;
        event.preventDefault();
        if (store.showJournal) void store.addJournalEntry();
        else store.requestNewTask();
        break;
      case 'J':
        event.preventDefault();
        switchProject(1);
        break;
      case 'K':
        event.preventDefault();
        switchProject(-1);
        break;
      case 'j':
        event.preventDefault();
        if (store.showMesa) navigateMesa(0, 1);
        else if (notesGrid()) navigateNotes(0, 1);
        else navigate(1, 0);
        break;
      case 'k':
        event.preventDefault();
        if (store.showMesa) navigateMesa(0, -1);
        else if (notesGrid()) navigateNotes(0, -1);
        else navigate(-1, 0);
        break;
      // Setas são alias de j/k só na Mesa e na grade de notas: fora delas rolam a página.
      case 'ArrowDown':
        if (store.showMesa) {
          event.preventDefault();
          navigateMesa(0, 1);
        } else if (notesGrid()) {
          event.preventDefault();
          navigateNotes(0, 1);
        }
        break;
      case 'ArrowUp':
        if (store.showMesa) {
          event.preventDefault();
          navigateMesa(0, -1);
        } else if (notesGrid()) {
          event.preventDefault();
          navigateNotes(0, -1);
        }
        break;
      case 'h':
        // Na Mesa `h`/`l` andam nas colunas da lista, não nas abas.
        event.preventDefault();
        if (store.showMesa) navigateMesa(-1, 0);
        else if (notesGrid()) navigateNotes(-1, 0);
        else navigate(0, -1);
        break;
      case 'l':
        event.preventDefault();
        if (store.showMesa) navigateMesa(1, 0);
        else if (notesGrid()) navigateNotes(1, 0);
        else navigate(0, 1);
        break;
      case 'Enter': {
        if (store.showCanvas) break;
        if (store.showMesa) {
          event.preventDefault();
          openMesaItem();
          break;
        }
        if (notesGrid()) {
          event.preventDefault();
          openActiveNote();
          break;
        }
        const task = selectedTask();
        if (task) {
          event.preventDefault();
          store.openTaskInProject(task.project_id, task.id);
        }
        break;
      }
      case 'x': {
        // Card de campanha não se conclui: o acervo não tem coluna Done.
        if (store.showCanvas || store.profile === 'dnd') break;
        const task = selectedTask();
        if (task) {
          event.preventDefault();
          store.toggleComplete(task);
        }
        break;
      }
      case 't':
        if (!store.showCanvas && store.selectedTaskId) {
          event.preventDefault();
          store.requestChecklist();
        }
        break;
      case '[':
        if (store.showMesa) {
          event.preventDefault();
          switchMesaTab(-1);
          break;
        }
        if (!store.showCanvas && store.selectedTaskId) {
          event.preventDefault();
          moveSelectedSection(-1);
        }
        break;
      case ']':
        if (store.showMesa) {
          event.preventDefault();
          switchMesaTab(1);
          break;
        }
        if (!store.showCanvas && store.selectedTaskId) {
          event.preventDefault();
          moveSelectedSection(1);
        }
        break;
      case 'Delete':
      case 'Backspace':
        if (!store.showCanvas && store.selectedTaskId) {
          event.preventDefault();
          deleteSelected();
        }
        break;
    }
  }

  /**
   * Esc na página. Fichas e cards do catálogo têm camada própria e respondem
   * antes; aqui fica o que é da página: sair da busca, do título da sessão da
   * Mesa e da nota aberta nas Notas.
   */
  function onPageEscape(target: EventTarget | null): boolean {
    // A paleta de comandos trata a tecla no próprio campo.
    if (paletteOpen) return false;
    // Esc devolve o foco ao app a partir da busca do `/`, sem apagar o termo:
    // assim as teclas globais voltam a funcionar sem o mouse.
    if (isPageSearch(target)) {
      target.blur();
      return true;
    }
    // Modal aberto: a tecla é dele (e a camada dele é a de cima).
    if (store.editingTaskId || store.editingCharacterId || store.checklistTaskId) return false;
    if (selectMenuOpen()) return false;
    // Na Mesa o Enter abre a sessão pondo o cursor no título: `Esc` sai do
    // campo e devolve o foco para a navegação.
    if (store.showMesa && isTyping(target)) {
      (target as HTMLElement).blur();
      return true;
    }
    // Nas Notas, `Esc` fora dos campos (que têm o próprio Esc para sair) volta
    // da nota aberta para a grade.
    if (store.showJournal && store.journalOpenNoteId) {
      if (isTyping(target)) return false;
      store.closeNote();
      return true;
    }
    return false;
  }

  /** Ajuda aberta responde ao Esc antes da página. */
  $effect(() => {
    if (!store.helpOpen) return;
    return escapeLayer(ESCAPE.help, () => {
      store.helpOpen = false;
    });
  });

  /** Página: a camada de baixo, atrás de qualquer ficha ou card. */
  $effect(() => escapeLayer(ESCAPE.page, (event) => onPageEscape(event.target)));
</script>

<svelte:window onkeydown={onKeydown} />

{#if paletteOpen}
  <CommandPalette onclose={() => (paletteOpen = false)} />
{/if}

{#if store.helpOpen}
  <div class="overlay">
    <button class="backdrop" aria-label="Fechar ajuda" onclick={() => (store.helpOpen = false)}></button>
    <div class="help" role="dialog" aria-modal="true" aria-label="Atalhos de teclado">
      <header>
        <h2>Atalhos de teclado</h2>
        <button class="ghost" onclick={() => (store.helpOpen = false)}>×</button>
      </header>
      <div class="groups">
        {#each cells as cell, i (i)}
          <div class="cell">
            {#each cell as group (group.title)}
              <section>
                <h3>{group.title}</h3>
                {#each group.items as [keys, label] (keys)}
                  <div class="row">
                    <kbd>{keys}</kbd>
                    <span>{label}</span>
                  </div>
                {/each}
              </section>
            {/each}
          </div>
        {/each}
      </div>
    </div>
  </div>
{/if}

<style>
  .overlay {
    position: fixed;
    inset: 0;
    z-index: 2000;
    display: flex;
    align-items: flex-start;
    justify-content: center;
    padding: 48px 16px;
    overflow-y: auto;
  }

  .backdrop {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    padding: 0;
    border: none;
    border-radius: 0;
    background: rgba(0, 0, 0, 0.55);
    cursor: default;
  }

  .backdrop:hover {
    border: none;
  }

  .help {
    position: relative;
    z-index: 1;
    width: 100%;
    max-width: 780px;
    border: 1px solid var(--border);
    border-radius: 12px;
    background: var(--panel);
    box-shadow: 0 20px 60px rgba(0, 0, 0, 0.5);
  }

  .help header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 16px 18px 0;
  }

  .help h2 {
    margin: 0;
    font-size: 16px;
  }

  .groups {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 18px 28px;
    padding: 14px 18px 18px;
  }

  .cell {
    display: grid;
    align-content: start;
    gap: 18px;
  }

  @media (max-width: 720px) {
    .groups {
      grid-template-columns: 1fr;
    }
  }

  .groups section h3 {
    margin: 0 0 8px;
    font-size: 13px;
    color: var(--muted);
  }

  .row {
    display: flex;
    align-items: baseline;
    gap: 12px;
    padding: 2px 0;
  }

  kbd {
    flex: 0 0 120px;
    font: inherit;
    font-size: 12px;
    color: var(--text);
    background: var(--panel-2);
    border: 1px solid var(--border);
    border-radius: 6px;
    padding: 1px 6px;
    text-align: center;
  }

  .row span {
    color: var(--muted);
    font-size: 13px;
  }
</style>
