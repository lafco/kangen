<script lang="ts">
  import { autoGrow } from '../actions';
  import { store } from '../store.svelte.js';
  import Icon from './Icon.svelte';
  import DateField from './DateField.svelte';
  import SessionPicker from './SessionPicker.svelte';
  import type { JournalEntry, JournalLink, Task } from '../types';

  let { session }: { session: JournalEntry } = $props();

  /** Remoção em duas etapas: a primeira pergunta, a segunda remove. */
  let confirmingDelete = $state(false);
  /** Busca de cards do acervo para trazer para esta sessão. */
  let pickerOpen = $state(false);
  /** Menu de contexto do chip (botão direito): tirar o vínculo da sessão. */
  let chipMenu = $state<{ link: JournalLink; x: number; y: number } | null>(null);

  const links = $derived(store.linksOfSession(session.id));

  /** Cards de encontro vinculados a esta sessão: são o que se ativa na mesa. */
  const encounters = $derived(
    links
      .map((link) => store.tasks.find((task) => task.id === link.task_id))
      .filter((task): task is Task => !!task && store.isEncounter(task)),
  );

  /** Combates já encerrados nesta sessão, para o resumo da noite. */
  const pastCombats = $derived(store.combatsOfSession(session.id));

  /** Última entrega de loot (aviso passageiro da tela, não é estado salvo). */
  let lootNotice = $state<string | null>(null);

  /** Dá o loot do encontro ao PC escolhido: um clique, sem marcar item. */
  async function giveLoot(combatId: string, characterId: string, name: string) {
    const transfer = await store.giveCombatLoot(combatId, characterId);
    if (!transfer) return;
    const parts = [
      `${transfer.total_items} ${transfer.total_items === 1 ? 'item' : 'itens'}`,
      transfer.gold > 0 ? `${transfer.gold} PO` : '',
    ].filter(Boolean);
    lootNotice = `${name}: ${parts.join(' · ')}`;
    setTimeout(() => (lootNotice = null), 6000);
  }

  /** Rótulo do combate: nome, rodadas e XP dos derrotados. */
  function combatLine(id: string): string {
    const xp = store.xpOfCombat(id);
    return xp > 0 ? `${xp} XP` : 'sem XP';
  }

  /** Duração entre o início e o fim, em minutos ("42 min"). */
  function combatDuration(start: string, end: string | null): string {
    if (!end) return '';
    const minutes = Math.max(
      0,
      Math.round((new Date(end).getTime() - new Date(start).getTime()) / 60000),
    );
    if (minutes < 60) return `${minutes} min`;
    return `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
  }

  /** Ativa o combate do encontro nesta sessão. */
  async function activate(taskId: string) {
    await store.startCombat(taskId, session.id);
  }

  /** Abre o card ou a ficha vinculada (o vínculo guarda só o nome). */
  function openLink(link: JournalLink) {
    if (link.task_id) void store.openTask(link.task_id);
    else if (link.character_id) void store.openCharacter(link.character_id);
  }

  function labelOf(link: JournalLink): string {
    return link.task_title ?? link.character_name ?? '';
  }

  /**
   * Menu do chip. Só o botão direito (ou a tecla de menu) remove o vínculo, para
   * um clique no chip nunca desfazer nada por engano.
   */
  function openChipMenu(event: MouseEvent | KeyboardEvent, link: JournalLink) {
    event.preventDefault();
    event.stopPropagation();
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const x = 'clientX' in event ? event.clientX : rect.left;
    const y = 'clientY' in event ? event.clientY : rect.bottom;
    chipMenu = {
      link,
      x: Math.max(8, Math.min(x, window.innerWidth - 200)),
      y: Math.max(8, Math.min(y, window.innerHeight - 120)),
    };
  }

  async function unlinkFromMenu() {
    const current = chipMenu;
    chipMenu = null;
    if (current) await store.unlinkSession(current.link.id);
  }
  /** Já jogada: a data passou. Sessão sem data ainda está por acontecer. */
  const played = $derived(!!session.entry_date && session.entry_date < todayKey());

  function todayKey(): string {
    const now = new Date();
    const pad = (n: number) => (n < 10 ? `0${n}` : String(n));
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  }

  function saveTitle(event: Event) {
    const title = (event.currentTarget as HTMLInputElement).value.trim();
    if (title && title !== session.title) void store.updateSession(session.id, { title });
  }

  // --- Notas: salvamento com respiro (o campo é a fonte da verdade) ---------

  let timer: ReturnType<typeof setTimeout> | null = null;

  function scheduleContent(event: Event) {
    const content = (event.currentTarget as HTMLTextAreaElement).value;
    if (content === session.content) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      void store.updateSession(session.id, { content });
    }, 600);
  }

  function flushContent(event: Event) {
    if (timer) clearTimeout(timer);
    timer = null;
    const content = (event.currentTarget as HTMLTextAreaElement).value;
    if (content !== session.content) void store.updateSession(session.id, { content });
  }

  async function remove() {
    if (!confirmingDelete) {
      confirmingDelete = true;
      return;
    }
    confirmingDelete = false;
    await store.deleteSession(session.id);
  }
</script>

<article
  class="session"
  class:played
  class:archived={session.archived}
  data-session-id={session.id}
  data-mesa-item={session.id}
  data-mesa-active={store.mesaActiveId === session.id ? '' : undefined}
  data-mesa-focus=".session-title"
>
  <div class="session-head">
    <input
      class="session-title"
      value={session.title}
      placeholder="Título da sessão"
      aria-label="Título da sessão"
      onchange={saveTitle}
    />
    <span class="state" class:played>{played ? 'jogada' : 'a jogar'}</span>
    {#if session.archived}
      <span class="state archived">arquivada</span>
    {/if}
    <div class="date">
      <DateField
        value={session.entry_date}
        ariaLabel="Data da sessão"
        compact
        onchange={(iso) => void store.updateSession(session.id, { entry_date: iso })}
      />
    </div>
    <button
      class="ghost archive"
      title={session.archived ? 'Desarquivar sessão' : 'Arquivar sessão'}
      aria-label={session.archived
        ? `Desarquivar sessão ${session.title || 'sem título'}`
        : `Arquivar sessão ${session.title || 'sem título'}`}
      onclick={() => void store.archiveSession(session.id, !session.archived)}
    >
      <Icon name={session.archived ? 'restore' : 'archive'} size="0.9em" />
    </button>
    {#if confirmingDelete}
      <button class="ghost danger" onclick={remove}>Remover mesmo</button>
      <button class="ghost" onclick={() => (confirmingDelete = false)}>Cancelar</button>
    {:else}
      <button
        class="ghost remove"
        title="Remover sessão"
        aria-label="Remover sessão {session.title || 'sem título'}"
        onclick={remove}
      >
        <Icon name="trash" size="0.9em" />
      </button>
    {/if}
  </div>

  <textarea
    rows="6"
    value={session.content}
    placeholder="O que vou trazer para a próxima sessão e, depois de jogar, o que aconteceu."
    aria-label="Notas da sessão {session.title || 'sem título'}"
    use:autoGrow={session.content}
    oninput={scheduleContent}
    onblur={flushContent}
  ></textarea>

  <div class="links">
    <h4>Cards e fichas ({links.length})</h4>
    <div class="chips">
      {#each links as link (link.id)}
        <span class="chip" class:character={!!link.character_id}>
          <button
            type="button"
            class="open"
            title="Abrir {labelOf(link)} · botão direito tira da sessão"
            onclick={() => openLink(link)}
            oncontextmenu={(event) => openChipMenu(event, link)}
            onkeydown={(event) => {
              if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
                openChipMenu(event, link);
              }
            }}
          >
            <Icon name={link.task_id ? 'card' : 'shield'} size="0.8em" />
            <span class="label">{labelOf(link)}</span>
          </button>
        </span>
      {/each}
    </div>

    <button class="ghost add-card" onclick={() => (pickerOpen = true)}>
      <Icon name="plus" size="1em" />
      Adicionar cards e fichas
    </button>
  </div>

  <div class="encounters">
    <h4>Encontros desta sessão</h4>
    {#each encounters as task (task.id)}
      <div class="enc-row">
        <button class="enc-name" title="Abrir o encontro" onclick={() => void store.openTask(task.id)}>
          {task.title}
        </button>
        <span class="enc-meta">
          {task.monster_count} {task.monster_count === 1 ? 'monstro' : 'monstros'}
        </span>
        {#if store.activeCombat}
          <button
            class="ghost"
            disabled
            title="Já existe um combate ativo"
          >
            Ativar
          </button>
        {:else}
          <button class="primary" onclick={() => void activate(task.id)}>Ativar</button>
        {/if}
      </div>
    {:else}
      <p class="enc-hint">
        Vincule um card da coluna Encontros para ativar o combate da noite daqui.
      </p>
    {/each}

    {#if pastCombats.length > 0}
      <div class="past">
        {#each pastCombats as combat (combat.id)}
          <div class="past-row">
            <Icon name="check" size="0.85em" />
            <span class="past-name">{combat.name}</span>
            <span class="past-meta">
              {combat.round} {combat.round === 1 ? 'rodada' : 'rodadas'} ·
              {combatLine(combat.id)}
              {#if store.pcsOf(combat.id).length > 0 && store.xpOfCombat(combat.id) > 0}
                · {store.xpPerPc(combat.id)} XP por PC
              {/if}
              {#if combat.finished_at}
                · {combatDuration(combat.started_at, combat.finished_at)}
              {/if}
            </span>
            {#if store.pcsOf(combat.id).length > 0}
              <span class="loot-give" aria-label="Entregar o loot do combate">
                <span class="loot-label">Loot:</span>
                {#each store.pcsOf(combat.id) as pc (pc.id)}
                  <button
                    class="loot-pc"
                    title="Entregar o loot do encontro a {pc.name}"
                    onclick={() => void giveLoot(combat.id, pc.character_id!, pc.name)}
                  >
                    {pc.name}
                  </button>
                {/each}
              </span>
            {/if}
          </div>
        {/each}
        {#if lootNotice}
          <p class="loot-notice">Loot entregue — {lootNotice}</p>
        {/if}
      </div>
    {/if}
  </div>
</article>

{#if chipMenu}
  <button
    class="menu-backdrop"
    aria-label="Fechar menu"
    onclick={() => (chipMenu = null)}
    oncontextmenu={(event) => {
      event.preventDefault();
      chipMenu = null;
    }}
  ></button>
  <div
    class="context-menu"
    style="left: {chipMenu.x}px; top: {chipMenu.y}px"
    role="menu"
    aria-label="Ações do vínculo"
  >
    <button role="menuitem" onclick={() => void unlinkFromMenu()}>
      <Icon name="trash" size="1em" /> Tirar da sessão
    </button>
  </div>
{/if}

{#if pickerOpen}
  <SessionPicker {session} onclose={() => (pickerOpen = false)} />
{/if}

<style>
  .session {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 10px;
    border: 1px solid var(--border);
    border-radius: 10px;
    background: var(--panel);
  }

  /* Já jogada: fica um pouco recuada, o histórico não compete com a próxima. */
  .session.played {
    background: var(--panel-2);
  }

  /* Arquivada: aparece só com o filtro de arquivadas, e recuada. */
  .session.archived {
    opacity: 0.7;
  }

  .state.archived {
    border-color: var(--border);
    color: var(--muted);
  }

  .session-head {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }

  .session-title {
    flex: 1 1 180px;
    border-color: transparent;
    background: transparent;
    padding: 4px 6px;
    font-size: 14px;
    font-weight: 600;
  }

  .session-title:hover,
  .session-title:focus {
    background: var(--panel-2);
    border-color: var(--border);
  }

  .state {
    flex: none;
    padding: 1px 8px;
    border: 1px solid var(--border);
    border-radius: 999px;
    color: var(--muted);
    font-size: 11px;
  }

  .state.played {
    border-color: color-mix(in srgb, var(--accent) 40%, transparent);
    color: var(--accent);
  }

  .date {
    flex: none;
    width: 132px;
  }

  .session textarea {
    /* Notas da sessão: teto maior que o padrão, porque é texto de sessão. */
    --textarea-max: min(60vh, 520px);
    min-height: 110px;
    font-size: 13px;
    line-height: 1.5;
  }

  .links {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding-top: 8px;
    border-top: 1px solid var(--border);
  }

  .links h4 {
    margin: 0;
    color: var(--muted);
    font-size: 11px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }

  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  /* Etiqueta do vínculo: clique abre; botão direito remove (no menu). */
  .chip {
    display: inline-flex;
    align-items: center;
    max-width: 240px;
    border: 1px solid var(--border);
    border-radius: 999px;
    background: var(--panel-2);
    font-size: 11px;
  }

  .chip.character {
    border-color: color-mix(in srgb, var(--accent) 40%, var(--border));
  }

  .chip .open {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-width: 0;
    padding: 2px 9px;
    border: none;
    border-radius: 999px;
    background: transparent;
    color: var(--text);
    font-size: 11px;
  }

  .chip .open:hover {
    background: color-mix(in srgb, var(--text) 8%, transparent);
  }

  .chip .label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* Menu do botão direito no chip. */
  .menu-backdrop {
    position: fixed;
    inset: 0;
    z-index: 1090;
    padding: 0;
    border: none;
    border-radius: 0;
    background: transparent;
    cursor: default;
  }

  .menu-backdrop:hover {
    border: none;
  }

  .context-menu {
    position: fixed;
    z-index: 1100;
    min-width: 176px;
    display: flex;
    flex-direction: column;
    padding: 4px;
    border: 1px solid var(--border);
    border-radius: 10px;
    background: var(--panel);
    box-shadow: 0 12px 40px rgba(0, 0, 0, 0.5);
  }

  .context-menu button {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    padding: 7px 9px;
    background: transparent;
    border: none;
    border-radius: 7px;
    text-align: left;
  }

  .context-menu button:hover,
  .context-menu button:focus {
    background: var(--panel-2);
    border: none;
  }

  .add-card {
    align-self: flex-start;
    display: inline-flex;
    align-items: center;
    gap: 5px;
  }

  /* Encontros da sessão: é daqui que o combate da noite é ativado. */
  .encounters {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding-top: 8px;
    border-top: 1px solid var(--border);
  }

  .encounters h4 {
    margin: 0;
    color: var(--muted);
    font-size: 11px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }

  .enc-row {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 9px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--panel-2);
  }

  .enc-name {
    flex: 1;
    min-width: 0;
    padding: 0;
    border: none;
    background: transparent;
    font-size: 12.5px;
    font-weight: 500;
    text-align: left;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .enc-name:hover {
    border: none;
    background: transparent;
    text-decoration: underline;
  }

  .enc-meta {
    flex: none;
    color: var(--muted);
    font-size: 11px;
  }

  .enc-hint {
    margin: 0;
    color: var(--muted);
    font-size: 12px;
    opacity: 0.8;
  }

  .past {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding-top: 4px;
  }

  .past-row {
    display: flex;
    align-items: center;
    gap: 6px;
    color: var(--muted);
    font-size: 11.5px;
  }

  .past-name {
    color: var(--text);
    font-weight: 500;
  }

  .past-meta {
    font-variant-numeric: tabular-nums;
  }

  /* Entrega do loot: um botão por PC do combate, um clique cada. */
  .loot-give {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    margin-left: auto;
  }

  .loot-label {
    color: var(--muted);
    font-size: 11px;
  }

  .loot-pc {
    padding: 2px 8px;
    border-radius: 999px;
    font-size: 11px;
    font-weight: 500;
  }

  .loot-notice {
    margin: 2px 0 0;
    color: var(--muted);
    font-size: 11.5px;
  }

  .remove {
    padding: 4px;
  }
</style>
