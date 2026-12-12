import js from "@eslint/js";
import ts from "@typescript-eslint/eslint-plugin";
import parser from "@typescript-eslint/parser";

export default [
  { ignores: ["dist/**", "out/**", ".extension-build-*/**"] },
  { files: ["**/*.{js,mjs,jsx,ts,tsx}"], rules: { ...js.configs.recommended.rules, "no-undef": "off" } },
  {
    files: ["**/*.{jsx,ts,tsx}"],
    languageOptions: { parser, parserOptions: { ecmaFeatures: { jsx: true } } },
    plugins: { "@typescript-eslint": ts },
    rules: ts.configs.recommended.rules,
  },
  {
    files: ["**/*.{jsx,ts,tsx}"],
    rules: {
      "no-unused-vars": "off",
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
    },
  },
  { files: ["**/*.{js,mjs}"], rules: { "no-unused-vars": ["error", { argsIgnorePattern: "^_" }] } },
  // Keep functions small enough to read in one screen. These start as warnings while
  // existing code is split up, and become errors once the codebase passes them.
  {
    files: ["src/**/*.{js,mjs,jsx,ts,tsx}"],
    rules: {
      complexity: ["warn", 15],
      "max-depth": ["warn", 4],
      "max-params": ["warn", 5],
      "max-lines-per-function": ["warn", { max: 80, skipBlankLines: true, skipComments: true }],
    },
  },
];
