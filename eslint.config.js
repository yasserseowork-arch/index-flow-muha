"use strict";
const js = require("@eslint/js");
const globals = require("globals");

const commonRules = {
  "no-empty": ["error", { allowEmptyCatch: true }],
  "no-unused-vars": ["error", { args: "none", caughtErrors: "none" }],
  "no-constant-condition": ["error", { checkLoops: false }],
  "no-useless-escape": "error",
  "no-undef": "error"
};

module.exports = [
  { ignores: ["node_modules/**", "index-flow.zip"] },
  js.configs.recommended,
  {
    files: ["index-flow/*.js"],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "script",
      globals: {
        ...globals.browser,
        ...globals.serviceworker,
        ...globals.webextensions,
        chrome: "readonly"
      }
    },
    rules: commonRules
  },
  {
    files: ["tools/*.js"],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "commonjs",
      globals: { ...globals.node }
    },
    rules: commonRules
  }
];
