import js from "@eslint/js";
import ts from "@typescript-eslint/eslint-plugin";
import parser from "@typescript-eslint/parser";

export default [
  { ignores: ["dist/**", "out/**", ".extension-build-*/**"] },
  { files: ["**/*.{js,mjs,jsx,ts,tsx}"], rules: { ...js.configs.recommended.rules, "no-undef": "off" } },
  {
    files: ["**/*.{ts,tsx}"],
    languageOptions: { parser, parserOptions: { ecmaFeatures: { jsx: true } } },
    plugins: { "@typescript-eslint": ts },
    rules: ts.configs.recommended.rules,
  },
  {
    files: ["**/*.{ts,tsx}"],
    rules: {
      "no-unused-vars": "off",
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
    },
  },
  { files: ["**/*.{js,mjs}"], rules: { "no-unused-vars": ["error", { argsIgnorePattern: "^_" }] } },
  // Keep functions small enough to read in one screen.
  {
    files: ["src/**/*.{ts,tsx}"],
    rules: {
      complexity: ["error", 15],
      "max-depth": ["error", 4],
      "max-params": ["error", 5],
      "max-lines-per-function": ["error", { max: 80, skipBlankLines: true, skipComments: true }],
    },
  },
  // JSX markup takes many lines per element, so components get more room than logic.
  {
    files: ["src/**/*.tsx"],
    rules: { "max-lines-per-function": ["error", { max: 150, skipBlankLines: true, skipComments: true }] },
  },
  // Known exception: code that reads job board pages and API responses. It walks loosely
  // typed DOM and JSON where every field is optional, and functions injected with
  // executeScript must stay self-contained. These stay warnings and are split one board at a
  // time, together with fixture tests for that board.
  {
    files: [
      "src/job-boards/capture.ts",
      "src/job-boards/content/**",
      "src/job-boards/history/**",
      "src/job-boards/parsers/**",
      "src/background/glints-capture.ts",
    ],
    rules: { complexity: "warn", "max-depth": "warn", "max-lines-per-function": "warn" },
  },
];
