// Stylelint checks CSS correctness. Formatting stays with Prettier, and the
// Svelte compiler already reports unused selectors.
export default {
  extends: ["stylelint-config-recommended"],
  overrides: [
    {
      files: ["**/*.svelte"],
      customSyntax: "postcss-html",
    },
  ],
  rules: {
    // :global() is Svelte syntax, not a CSS pseudo-class.
    "selector-pseudo-class-no-unknown": [true, { ignorePseudoClasses: ["global"] }],
    // Tailwind v4 directives used in src/app.css.
    "at-rule-no-unknown": [true, { ignoreAtRules: ["theme", "custom-variant"] }],
    // Component styles deliberately order base rules before state variants.
    "no-descending-specificity": null,
  },
};
