import js from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";
import tseslint from "typescript-eslint";

// Architecture rules. Each message says what to do instead, so an agent can fix it without guessing.
// harness/architecture.test.ts proves that every rule fires.
const rules = {
  router: {
    selector:
      "ImportSpecifier[imported.name=/^(BrowserRouter|HashRouter|MemoryRouter|RouterProvider|createBrowserRouter|createHashRouter)$/]",
    message:
      "Only the Shell owns the root router. Use <Routes>, <Link> or useNavigate from react-router, which share the Shell's router. See MODULE_CONTRACT.md.",
  },
  storage: {
    selector:
      ":matches(Identifier[name=/^(localStorage|sessionStorage|indexedDB)$/], MemberExpression[property.name='cookie'][object.name='document'])",
    message:
      "Browser storage may hold only theme and locale, in the Shell's preferences.tsx. Keep server data in TanStack Query. See SECURITY.md.",
  },
  fetch: {
    selector:
      ":matches(CallExpression[callee.name='fetch'], NewExpression[callee.name=/^(XMLHttpRequest|WebSocket|EventSource)$/])",
    message:
      "Call APIs through workspace.api from @workspace/sdk. It enforces the path allowlist, CSRF header and same-origin rule.",
  },
  code: {
    selector:
      ":matches(CallExpression[callee.name='eval'], NewExpression[callee.name='Function'], JSXAttribute[name.name='dangerouslySetInnerHTML'], Identifier[name='FEDERATION_ALLOW_NEW_FUNCTION'], Property[key.name='getPublicPath'])",
    message:
      "Runtime code or HTML from strings breaks the script-src 'self' policy. Use normal modules and JSX. See SECURITY.md.",
  },
};
const syntax = (...keys) => ({
  "no-restricted-syntax": ["error", ...keys.map((key) => rules[key])],
});
const imports = (...patterns) => ({ "no-restricted-imports": ["error", { patterns }] });

const appImports = {
  regex:
    "(^@workspace/(shell|[a-z]+-remote)(/|$))|(^(\\.\\./)+(apps/)?(workspace-shell|[a-z]+-remote)(/|$))",
  message:
    "Apps must not import each other. Remotes load at runtime through the registry; put shared types in packages/contracts.",
};
const standalone = {
  regex: "standalone(\\.tsx)?$",
  message: "standalone.tsx is a development entry. The federated entry is src/app/App.tsx.",
};
const federationRuntime = {
  regex: "^@module-federation/",
  message: "Only the Shell's features/federation folder may use the federation runtime.",
};

export default tseslint.config(
  {
    ignores: ["**/dist/", ".artifacts/", "**/node_modules/", "playwright-report/", "test-results/"],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  { rules: { "@typescript-eslint/consistent-type-imports": "error" } },
  {
    files: ["**/*.{js,mjs}", "tests/**/*.ts", "harness/**/*.ts", "*.config.ts"],
    languageOptions: { globals: globals.node },
  },
  {
    files: ["{apps,packages}/*/src/**/*.{ts,tsx}"],
    ...reactHooks.configs.flat.recommended,
  },
  {
    files: ["{apps,packages}/*/src/**/*.{ts,tsx}"],
    rules: {
      ...syntax("router", "storage", "fetch", "code"),
      ...imports(appImports, standalone, federationRuntime),
    },
  },
  // The exceptions below are the complete list. Add one only with an ADR.
  {
    files: ["apps/workspace-shell/src/app/App.tsx", "apps/*-remote/src/standalone.tsx"],
    rules: syntax("storage", "fetch", "code"),
  },
  {
    files: ["apps/workspace-shell/src/app/preferences.tsx"],
    rules: syntax("router", "fetch", "code"),
  },
  {
    files: ["packages/workspace-sdk/src/index.ts"],
    rules: syntax("router", "storage", "code"),
  },
  {
    files: ["apps/workspace-shell/src/features/federation/**/*.{ts,tsx}"],
    rules: imports(appImports, standalone),
  },
  {
    // Tests name forbidden values to prove they are refused. They never ship.
    files: ["{apps,packages}/*/src/**/*.test.{ts,tsx}"],
    rules: { "no-restricted-syntax": "off" },
  },
);
