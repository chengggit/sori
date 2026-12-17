export type FilterMatch = "all" | "any";
export type FilterField = "word" | "type" | "tag" | "source" | "definition" | "example" | "status";
export type FilterOperator =
  | "is"
  | "isNot"
  | "contains"
  | "doesNotContain"
  | "startsWith"
  | "endsWith"
  | "has"
  | "doesNotHave"
  | "isEmpty"
  | "isNotEmpty";

export type FilterCondition = {
  field: FilterField;
  operator: FilterOperator;
  value?: string;
};

export type FilterGroup = {
  match: FilterMatch;
  conditions: FilterNode[];
};

export type FilterNode = FilterGroup | FilterCondition;

export type CardStatus = "new" | "learning" | "due";
export type FilterStatus = CardStatus | "scheduled";

const WORD_TYPES = [
  "noun",
  "verb",
  "adjective",
  "adverb",
  "pronoun",
  "determiner",
  "particle",
  "conjunction",
  "interjection",
  "numeral",
  "phrase",
] as const;

export const CARD_STATUS_OPTIONS: { value: CardStatus; label: string }[] = [
  { value: "new", label: "New" },
  { value: "learning", label: "Learning" },
  { value: "due", label: "Due" },
];

export const TYPE_OPTIONS = WORD_TYPES.map((value) => ({ value, label: value }));

export const STATUS_FILTER_OPTIONS: { value: FilterStatus; label: string }[] = [
  ...CARD_STATUS_OPTIONS,
  { value: "scheduled", label: "Scheduled" },
];

export const FIELD_OPTIONS: { value: FilterField; label: string }[] = [
  { value: "word", label: "Word" },
  { value: "type", label: "Type" },
  { value: "tag", label: "Tag" },
  { value: "source", label: "Source" },
  { value: "definition", label: "Definition" },
  { value: "example", label: "Example" },
  { value: "status", label: "SRS Status" },
];

const FIELD_LABELS: Record<FilterField, string> = {
  word: "word",
  type: "type",
  tag: "tag",
  source: "source",
  definition: "definition",
  example: "example",
  status: "SRS status",
};

const OPERATOR_LABELS: Record<FilterOperator, string> = {
  is: "is",
  isNot: "is not",
  contains: "contains",
  doesNotContain: "does not contain",
  startsWith: "starts with",
  endsWith: "ends with",
  has: "has",
  doesNotHave: "does not have",
  isEmpty: "is empty",
  isNotEmpty: "is not empty",
};

export type FilterOperatorOption = { value: FilterOperator; label: string };

const operators = (...values: FilterOperator[]): FilterOperatorOption[] =>
  values.map((value) => ({ value, label: OPERATOR_LABELS[value] }));

export const OPERATORS_BY_FIELD: Record<FilterField, FilterOperatorOption[]> = {
  word: operators("is", "isNot", "contains", "doesNotContain", "startsWith", "endsWith"),
  type: operators("is", "isNot"),
  tag: operators("has", "doesNotHave"),
  source: operators("is", "isNot", "contains", "doesNotContain", "isEmpty", "isNotEmpty"),
  definition: operators("contains", "doesNotContain", "isEmpty", "isNotEmpty"),
  example: operators("contains", "doesNotContain", "isEmpty", "isNotEmpty"),
  status: operators("is", "isNot"),
};

const MAX_FILTER_DEPTH = 8;
const MAX_FILTER_CONDITIONS = 64;
const MAX_FILTER_VALUE_CHARS = 500;

export function isFilterGroup(node: FilterNode): node is FilterGroup {
  return "conditions" in node;
}

export function operatorTakesValue(operator: FilterOperator): boolean {
  return operator !== "isEmpty" && operator !== "isNotEmpty";
}

function defaultOperator(field: FilterField): FilterOperator {
  return OPERATORS_BY_FIELD[field][0].value;
}

function defaultValue(field: FilterField): string | undefined {
  if (field === "type") return "noun";
  if (field === "status") return "new";
  return "";
}

export function createFilterCondition(field: FilterField = "type"): FilterCondition {
  return { field, operator: defaultOperator(field), value: defaultValue(field) };
}

export function createFilterGroup(): FilterGroup {
  return { match: "all", conditions: [createFilterCondition()] };
}

export function updateConditionField(condition: FilterCondition, field: FilterField) {
  condition.field = field;
  condition.operator = defaultOperator(field);
  condition.value = defaultValue(field);
}

export function updateConditionOperator(condition: FilterCondition, operator: FilterOperator) {
  condition.operator = operator;
  if (!operatorTakesValue(operator)) {
    condition.value = undefined;
  } else if (condition.value === undefined || condition.value === "") {
    condition.value = defaultValue(condition.field);
  }
}

function filterConditionCount(group: FilterGroup): number {
  return group.conditions.reduce(
    (sum, node) => sum + (isFilterGroup(node) ? filterConditionCount(node) : 1),
    0,
  );
}

export function validateFilter(filter: FilterGroup): string {
  if (!filter.conditions.length) return "Add at least one filter condition.";
  if (filterConditionCount(filter) > MAX_FILTER_CONDITIONS)
    return `Keep deck filters to at most ${MAX_FILTER_CONDITIONS} conditions.`;
  return validateGroup(filter, 0);
}

function validateGroup(group: FilterGroup, depth: number): string {
  if (depth > MAX_FILTER_DEPTH)
    return `Keep nested filter groups to at most ${MAX_FILTER_DEPTH} levels.`;
  for (const node of group.conditions) {
    if (isFilterGroup(node)) {
      if (!node.conditions.length) return "Add at least one condition to every filter group.";
      const error = validateGroup(node, depth + 1);
      if (error) return error;
      continue;
    }
    const allowed = OPERATORS_BY_FIELD[node.field].some((option) => option.value === node.operator);
    if (!allowed) return "Choose a supported operator for this filter.";
    const value = node.value?.trim() ?? "";
    if (operatorTakesValue(node.operator)) {
      if (!value) return "Enter a value for each filter condition.";
      if (Array.from(value).length > MAX_FILTER_VALUE_CHARS)
        return `Filter values must be ${MAX_FILTER_VALUE_CHARS} characters or fewer.`;
    }
    if (
      node.field === "status" &&
      !STATUS_FILTER_OPTIONS.some((status) => status.value === value.toLowerCase())
    ) {
      return "Choose New, Learning, Due, or Scheduled for SRS status.";
    }
  }
  return "";
}

export function describeFilter(filter: FilterGroup): string {
  return describeGroup(filter, true);
}

function describeGroup(group: FilterGroup, root: boolean): string {
  const joiner = group.match === "all" ? (root ? " · " : " AND ") : " OR ";
  return group.conditions
    .map((node) => {
      if (isFilterGroup(node)) return `(${describeGroup(node, false)})`;
      const field = FIELD_LABELS[node.field];
      const operator = OPERATOR_LABELS[node.operator];
      if (!operatorTakesValue(node.operator)) return `${field} ${operator}`;
      return `${field} ${operator} ${node.value?.trim() ?? ""}`;
    })
    .join(joiner);
}
