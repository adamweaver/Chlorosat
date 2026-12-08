import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";

// TODO(demo) Carter, CS-070: the CWE-79 lint rule (no dangerouslySetInnerHTML)
// and its tests are on branch fix/cwe-79-xss, not merged yet. See AGENTS.md,
// "Before the final demo".
const eslintConfig = defineConfig([
  ...nextVitals,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
