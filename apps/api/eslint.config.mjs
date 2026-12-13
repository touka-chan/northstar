import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: ["dist/**", "node_modules/**", "prisma/generated/**", ".data/**", "coverage/**"],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["src/**/*.ts", "test/**/*.ts", "scripts/**/*.ts", "prisma/**/*.ts"],
    rules: {
      "@typescript-eslint/no-unused-vars": "error",
      "@typescript-eslint/no-explicit-any": "warn",
      "no-console": "error",
    },
  },
  {
    // CLI scripts and the bootstrap entry point are expected to write to the console.
    files: ["scripts/**/*.ts", "src/main.ts", "prisma/seed.ts"],
    rules: { "no-console": "off" },
  },
  {
    // Plain CommonJS config files run in Node, not in the browser.
    files: ["**/*.js", "**/*.cjs"],
    languageOptions: {
      globals: { module: "writable", exports: "writable", require: "readonly", process: "readonly", __dirname: "readonly" },
    },
  }
);
