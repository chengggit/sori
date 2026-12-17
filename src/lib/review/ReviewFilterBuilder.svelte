<script lang="ts">
  import { Plus, X } from "@lucide/svelte";
  import { Button } from "$lib/components/ui/button";
  import { Input } from "$lib/components/ui/input";
  import { Select } from "$lib/components/ui/select";
  import {
    FIELD_OPTIONS,
    OPERATORS_BY_FIELD,
    STATUS_FILTER_OPTIONS,
    TYPE_OPTIONS,
    createFilterCondition,
    isFilterGroup,
    operatorTakesValue,
    updateConditionField,
    updateConditionOperator,
    type FilterCondition,
    type FilterField,
    type FilterGroup,
    type FilterMatch,
    type FilterOperator,
  } from "./filter";

  let {
    group = $bindable(),
    depth = 0,
  }: {
    group: FilterGroup;
    depth?: number;
  } = $props();

  const matchOptions = [
    { value: "all", label: "All conditions" },
    { value: "any", label: "Any condition" },
  ];
</script>

{#snippet conditionEditor(condition: FilterCondition, parent: FilterGroup, index: number)}
  <div class="condition-row" data-testid="filter-condition">
    <Select
      label="Filter field"
      value={condition.field}
      options={FIELD_OPTIONS}
      onValueChange={(value: string) => updateConditionField(condition, value as FilterField)}
      data-testid="filter-field"
    />
    <Select
      label="Filter operator"
      value={condition.operator}
      options={OPERATORS_BY_FIELD[condition.field]}
      onValueChange={(value: string) => updateConditionOperator(condition, value as FilterOperator)}
      data-testid="filter-operator"
    />
    {#if operatorTakesValue(condition.operator)}
      <div class="value-control">
        {#if condition.field === "type"}
          <Select
            label="Filter type value"
            value={condition.value ?? "noun"}
            options={TYPE_OPTIONS}
            onValueChange={(value: string) => (condition.value = value)}
            data-testid="filter-type-value"
          />
        {:else if condition.field === "status"}
          <Select
            label="Filter SRS status value"
            value={condition.value ?? "new"}
            options={STATUS_FILTER_OPTIONS}
            onValueChange={(value: string) => (condition.value = value)}
            data-testid="filter-status-value"
          />
        {:else}
          <Input
            aria-label="Filter value"
            value={condition.value ?? ""}
            placeholder="Filter value"
            maxlength={500}
            oninput={(event: Event) => {
              condition.value = (event.currentTarget as HTMLInputElement).value;
            }}
            data-testid="filter-value"
          />
        {/if}
      </div>
    {:else}
      <span class="no-value" aria-hidden="true">—</span>
    {/if}
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      aria-label="Remove filter"
      disabled={parent.conditions.length <= 1}
      onclick={() => parent.conditions.splice(index, 1)}
    >
      <X size={14} />
    </Button>
  </div>
{/snippet}

{#snippet groupEditor(node: FilterGroup, parent: FilterGroup | null, index: number, level: number)}
  <div
    class="filter-group"
    class:nested={level > 0}
    data-testid={level === 0 ? "filter-root" : "filter-group"}
  >
    <div class="group-head">
      <span class="group-label">{level === 0 ? "Match" : "Group matches"}</span>
      <Select
        label={level === 0 ? "Match filters" : "Match filter group"}
        value={node.match}
        options={matchOptions}
        style="width: 152px"
        onValueChange={(value: string) => (node.match = value as FilterMatch)}
        data-testid={level === 0 ? "filter-match" : "filter-group-match"}
      />
      {#if parent}
        <span class="remove-group">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Remove filter group"
            onclick={() => parent.conditions.splice(index, 1)}
          >
            <X size={14} />
          </Button>
        </span>
      {/if}
    </div>
    <div class="conditions">
      {#each node.conditions as child, childIndex (childIndex)}
        {#if isFilterGroup(child)}
          {@render groupEditor(child, node, childIndex, level + 1)}
        {:else}
          {@render conditionEditor(child, node, childIndex)}
        {/if}
      {/each}
    </div>
    <div class="group-actions">
      <Button
        type="button"
        variant="outline"
        size="sm"
        data-testid={level === 0 ? "add-filter" : "add-group-filter"}
        onclick={() => node.conditions.push(createFilterCondition())}
      >
        <Plus size={14} />Add filter
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        data-testid={level === 0 ? "add-group" : "add-nested-group"}
        onclick={() =>
          node.conditions.push({
            match: "any",
            conditions: [createFilterCondition()],
          })}
      >
        <Plus size={14} />Add group
      </Button>
    </div>
  </div>
{/snippet}

{@render groupEditor(group, null, -1, depth)}

<style>
  .filter-group {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
  }
  .filter-group.nested {
    padding: 12px;
    border: 1px solid var(--border);
    border-radius: 12px;
    background: var(--secondary);
  }
  .group-head {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .group-label {
    font-size: 12px;
    line-height: 16px;
    color: var(--muted-foreground);
    white-space: nowrap;
  }
  .remove-group {
    display: inline-flex;
    margin-left: auto;
  }
  .conditions {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .condition-row {
    display: grid;
    grid-template-columns: 112px 128px minmax(0, 1fr) 32px;
    align-items: center;
    gap: 8px;
  }
  .value-control {
    min-width: 0;
  }
  .no-value {
    color: var(--muted-foreground);
    font-size: 12px;
  }
  .group-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  @media (max-width: 560px) {
    .condition-row {
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    }
    .value-control {
      grid-column: 1 / -1;
    }
    .no-value {
      grid-column: 1 / 2;
    }
    .condition-row :global(button[aria-label="Remove filter"]) {
      grid-column: 2 / 3;
      justify-self: end;
    }
  }
</style>
