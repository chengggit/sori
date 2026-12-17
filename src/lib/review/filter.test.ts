import { describe, expect, it } from "vitest";
import {
  createFilterCondition,
  createFilterGroup,
  describeFilter,
  updateConditionField,
  updateConditionOperator,
  validateFilter,
  type FilterGroup,
} from "./filter";

describe("review deck filters", () => {
  it("describes nested all/any filters for deck rows", () => {
    const filter: FilterGroup = {
      match: "all",
      conditions: [
        { field: "type", operator: "is", value: "noun" },
        {
          match: "any",
          conditions: [
            { field: "tag", operator: "has", value: "reading" },
            { field: "source", operator: "contains", value: "10CM" },
          ],
        },
      ],
    };
    expect(describeFilter(filter)).toBe("type is noun · (tag has reading OR source contains 10CM)");
    expect(validateFilter(filter)).toBe("");
  });

  it("validates filter conditions and nested group limits", () => {
    expect(validateFilter(createFilterGroup())).toBe("");
    expect(validateFilter({ match: "all", conditions: [] })).toBe("Add at least one filter condition.");
    expect(
      validateFilter({
        match: "all",
        conditions: [{ field: "tag", operator: "has", value: " " }],
      }),
    ).toBe("Enter a value for each filter condition.");
    expect(
      validateFilter({
        match: "all",
        conditions: [{ field: "status", operator: "is", value: "paused" }],
      }),
    ).toBe("Choose New, Learning, Due, or Scheduled for SRS status.");
    expect(
      validateFilter({
        match: "all",
        conditions: [{ field: "type", operator: "contains", value: "noun" }],
      }),
    ).toBe("Choose a supported operator for this filter.");
    expect(
      validateFilter({
        match: "all",
        conditions: [{ match: "any", conditions: [] }],
      }),
    ).toBe("Add at least one condition to every filter group.");
  });

  it("resets operators and values when fields or operators change", () => {
    const condition = createFilterCondition();
    expect(condition).toEqual({ field: "type", operator: "is", value: "noun" });
    updateConditionField(condition, "source");
    expect(condition).toEqual({ field: "source", operator: "is", value: "" });
    updateConditionOperator(condition, "isEmpty");
    expect(condition).toEqual({ field: "source", operator: "isEmpty", value: undefined });
    updateConditionOperator(condition, "contains");
    expect(condition).toEqual({ field: "source", operator: "contains", value: "" });
    updateConditionOperator(condition, "isNotEmpty");
    updateConditionOperator(condition, "is");
    expect(condition.value).toBe("");
    updateConditionField(condition, "status");
    expect(condition).toEqual({ field: "status", operator: "is", value: "new" });
  });
});
