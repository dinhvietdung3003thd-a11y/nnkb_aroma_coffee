import js from "@eslint/js";
import react from "eslint-plugin-react";
import globals from "globals";
export default [
  { ignores: ["**/dist/**", ".venv/**", ".local/**", "**/test-results/**"] },
  js.configs.recommended,
  { files: ["e2e/**/*.js"], languageOptions: { globals: globals.browser } },
  { files: ["**/*.js"], languageOptions: { globals: globals.node } },
  {
    files: ["**/*.jsx"],
    plugins: { react },
    languageOptions: {
      globals: globals.browser,
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    rules: { "react/jsx-uses-vars": "error", "react/jsx-no-undef": "error" },
  },
];
