// Stylelint checks CSS correctness. Formatting stays with Prettier, and the
// Svelte compiler already reports unused selectors.
const oddOrFractionalPx = [/(?<![\d.])(?!999px)\d*[13579]px(?![\d])/i, /\d*\.\d+px/i];

export default {
  extends: ["stylelint-config-recommended"],
  overrides: [
    {
      files: ["**/*.svelte"],
      customSyntax: "postcss-html",
    },
    {
      // Checkbox internals: the tick is drawn 9x5 inside a 16px box and the
      // box corner is 5px. Those are glyph geometry, not UI scale steps.
      files: ["src/lib/components/ui/checkbox/checkbox.svelte"],
      rules: {
        "declaration-property-value-disallowed-list": null,
      },
    },
  ],
  rules: {
    // :global() is Svelte syntax, not a CSS pseudo-class.
    "selector-pseudo-class-no-unknown": [true, { ignorePseudoClasses: ["global"] }],
    // Tailwind v4 directives used in src/app.css. @utility also provides the
    // scoping root for nesting selectors inside it (the utility class itself).
    "at-rule-no-unknown": [true, { ignoreAtRules: ["theme", "custom-variant", "utility"] }],
    "nesting-selector-no-missing-scoping-root": [true, { ignoreAtRules: ["utility"] }],
    // Component styles deliberately order base rules before state variants.
    "no-descending-specificity": null,
    // Design-system scales are even pixels; 999px is the full-pill radius.
    "declaration-property-value-disallowed-list": {
      "font-size": oddOrFractionalPx,
      "line-height": oddOrFractionalPx,
      "/^padding(-.*)?$/": oddOrFractionalPx,
      "/^margin(-.*)?$/": oddOrFractionalPx,
      gap: oddOrFractionalPx,
      "row-gap": oddOrFractionalPx,
      "column-gap": oddOrFractionalPx,
      "/^border-(?:[a-z-]+-)?radius$/": oddOrFractionalPx,
      top: oddOrFractionalPx,
      right: oddOrFractionalPx,
      bottom: oddOrFractionalPx,
      left: oddOrFractionalPx,
      "/^inset(-.*)?$/": oddOrFractionalPx,
      width: oddOrFractionalPx,
      height: oddOrFractionalPx,
      "/^(min|max)-(width|height)$/": oddOrFractionalPx,
    },
  },
};
