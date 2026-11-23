<script lang="ts">
  import { store } from '../store.svelte.js';
  import { entriesOf } from '../dnd';
  import { itemName, rarityLabel } from '../items.js';
  import ItemChips from './ItemChips.svelte';

  /**
   * Equipamento da ficha como chips do catálogo.
   *
   * Cada linha de `character_entries` com `kind = 'equipment'` vira um chip (o
   * mesmo `ItemChips` do loot do encontro): o item vinculado (`item_id`) abre
   * a ficha do catálogo e a quantidade é editada no chip. O que não casou com o
   * catálogo (categorias do livro como "Armas simples") fica só pelo nome.
   */
  let {
    editable = false,
    adding = false,
  }: {
    /** Edita quantidade e remove chips (modo de edição da ficha). */
    editable?: boolean;
    /** Mostra a busca do catálogo sem entrar no modo de edição. */
    adding?: boolean;
  } = $props();

  let saving = $state(false);

  const entries = $derived(entriesOf(store.characterEntries, 'equipment'));

  const chips = $derived(
    entries.map((entry) => ({
      id: entry.id,
      itemId: entry.item_id,
      name: entry.name,
      quantity: entry.quantity ?? 1,
    })),
  );

  /**
   * Catálogo no formato do `FuzzySelect`, com a quantidade que já está na
   * ficha e a raridade à direita (o retorno do Enter).
   */
  const itemOptions = $derived(
    store.items
      .filter((item) => !item.archived)
      .map((item) => {
        const inSheet = entries.find((entry) => entry.item_id === item.id);
        return {
          id: item.id,
          label: itemName(item),
          meta: [inSheet ? `${inSheet.quantity ?? 1} na ficha` : '', rarityLabel(item.rarity)]
            .filter(Boolean)
            .join(' · '),
        };
      }),
  );

  // A ficha abre com o catálogo ainda em memória do login, mas nem sempre.
  $effect(() => {
    if ((editable || adding) && !store.itemsLoaded) void store.loadItems();
  });

  /**
   * Adiciona do catálogo. Item já na ficha soma na quantidade em vez de abrir
   * outra linha: o chip é do item, não da unidade.
   */
  async function addItem(itemId: string) {
    if (saving) return;
    saving = true;
    await store.addEquipmentItem(itemId);
    saving = false;
  }

  /** Abre a ficha do item no catálogo (só o chip vinculado). */
  function openItem(itemId: string) {
    void store.openItem(itemId);
  }
</script>

<ItemChips
  items={chips}
  options={itemOptions}
  editable={editable || adding}
  label="Equipamento do personagem"
  placeholder="Adicionar item do catálogo"
  emptyText="Nenhum item encontrado"
  emptyLabel="Nenhum item no equipamento"
  onAdd={(id) => void addItem(id)}
  onOpen={openItem}
  onQuantity={(id, quantity) => void store.updateCharacterEntry(id, { quantity })}
  onRemove={(id) => void store.deleteCharacterEntry(id)}
/>
