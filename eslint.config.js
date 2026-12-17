import prettier from "eslint-config-prettier";
import path from "node:path";
import js from "@eslint/js";
import svelte from "eslint-plugin-svelte";
import { defineConfig, includeIgnoreFile } from "eslint/config";
import globals from "globals";
import ts from "typescript-eslint";
import svelteConfig from "./svelte.config.js";
import noArbitraryTailwindValues from "./eslint-rules/no-arbitrary-tailwind-values.js";
import requireDisplayNormalization from "./eslint-rules/require-display-normalization.js";

const gitignorePath = path.resolve(import.meta.dirname, ".gitignore");

export default defineConfig(
  includeIgnoreFile(gitignorePath),
  js.configs.recommended,
  ts.configs.recommendedTypeChecked,
  svelte.configs.recommended,
  prettier,
  svelte.configs.prettier,
  {
    languageOptions: {
      parserOptions: { projectService: { allowDefaultProject: ["*.js"] } },
      globals: { ...globals.browser, ...globals.node },
    },
    rules: {
      // typescript-eslint strongly recommend that you do not use the no-undef lint rule on TypeScript projects.
      // see: https://typescript-eslint.io/troubleshooting/faqs/eslint/#i-get-errors-from-the-no-undef-rule-about-global-variables-not-being-defined-even-though-there-are-no-typescript-errors
      "no-undef": "off",
    },
  },
  {
    files: ["**/*.svelte", "**/*.svelte.ts", "**/*.svelte.js"],
    languageOptions: {
      parserOptions: {
        projectService: true,
        extraFileExtensions: [".svelte"],
        parser: ts.parser,
        svelteConfig,
      },
    },
  },
  {
    files: ["src/**/*.svelte", "src/**/*.ts", "src/**/*.svelte.ts", "src/**/*.js"],
    plugins: {
      sori: {
        rules: {
          "no-arbitrary-tailwind-values": noArbitraryTailwindValues,
          "require-display-normalization": requireDisplayNormalization,
        },
      },
    },
    rules: {
      "sori/no-arbitrary-tailwind-values": "error",
      "sori/require-display-normalization": "error",
    },
  },
  {
    // The tooltip arrow is a rotated square whose 10px size, 2px corner and
    // pixel translation offsets align it with the trigger. That is arrow
    // geometry, not spacing or radius scale, so the scale rule is off here.
    files: ["src/lib/components/ui/tooltip/tooltip-content.svelte"],
    rules: {
      "sori/no-arbitrary-tailwind-values": "off",
    },
  },
  {
    // Local ESLint rules are plain JavaScript outside the app's TypeScript project.
    files: ["eslint-rules/*.js"],
    ...ts.configs.disableTypeChecked,
    rules: {
      ...ts.configs.disableTypeChecked.rules,
    },
  },
  {
    // Electron main/preload, Node scripts and their tests are plain JavaScript.
    // They are not part of the app's TypeScript project, so parse them without
    // the type-aware project service instead of adding them to tsconfig.json.
    files: ["**/*.cjs", "**/*.mjs"],
    ...ts.configs.disableTypeChecked,
    rules: {
      ...ts.configs.disableTypeChecked.rules,
      // `require()` is the normal module system in CommonJS files.
      "@typescript-eslint/no-require-imports": "off",
    },
  },
  {
    // Playwright specs install browser-side IPC mocks with page.addInitScript()
    // and page.evaluate(). Those mocks deliberately build partial `any` payloads
    // for arbitrary commands, so the unsafe-`any` family is not actionable here.
    // Other test-relevant checks (e.g. require-await, unbound-method) stay on.
    files: ["tests/e2e/**/*.ts"],
    rules: {
      "@typescript-eslint/no-explicit-any": "off",
      "@typescript-eslint/no-unsafe-argument": "off",
      "@typescript-eslint/no-unsafe-assignment": "off",
      "@typescript-eslint/no-unsafe-call": "off",
      "@typescript-eslint/no-unsafe-member-access": "off",
      "@typescript-eslint/no-unsafe-return": "off",
    },
  },
  {
    rules: {
      "svelte/button-has-type": "error",
    },
  },
);
