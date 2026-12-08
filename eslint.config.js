import js from '@eslint/js'
import prettier from 'eslint-config-prettier'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import globals from 'globals'
import tseslint from 'typescript-eslint'

// Layering rules. Each layer may import only from the layers listed in
// docs/architecture.md. Violations fail lint rather than review.
// A layer named on its own is as much an import as one of its files, so every group
// lists both: '**/store' catches `from '../store'`, '**/store/**' catches a file
// inside it.
//
// The bare '**/name' form matches any path ending in that segment, wherever it lives.
// That is what catches a relative escape like '../../ui/foo' from inside the domain, and
// it is why no file anywhere may be named ui.ts, store.ts, or persistence.ts: importing
// one would read as reaching into that layer. src/copy keeps clear of those names.
const layer = (name) => [`@/${name}`, `@/${name}/*`, `**/${name}`, `**/${name}/**`]

// Copy sits under no layer and above none. Every layer may import it, and it imports
// nothing, which is the only reason the domain is allowed to reach it: a validation
// message and the button beside it are read by one teacher in one sentence, so they come
// from one table.
const copyForbidden = [
  { group: layer('domain'), message: 'copy is words only; it must not import the domain' },
  { group: layer('store'), message: 'copy must not import store' },
  { group: layer('persistence'), message: 'copy must not import persistence' },
  { group: layer('ui'), message: 'copy must not import ui' },
  {
    group: ['react', 'react-dom', 'react/*', 'react-dom/*', 'zustand', 'zustand/*', 'immer'],
    message: 'copy has no dependencies',
  },
]

// One spelling for the import, so index.ts stays the contract rather than one door of
// several. Inside src/copy the relative imports of ./format and ./common are unaffected,
// because the copy block below replaces this rule for those files.
const copyEntryPoint = {
  group: ['@/copy/*', '@/copy/**', '**/copy/*', '**/copy/**'],
  message: 'import copy from @/copy',
}

const domainForbidden = [
  { group: layer('store'), message: 'domain must not import store' },
  {
    group: layer('persistence'),
    message: 'domain must not import persistence',
  },
  { group: layer('ui'), message: 'domain must not import ui' },
  {
    group: ['react', 'react-dom', 'react/*', 'react-dom/*', 'zustand', 'zustand/*', 'immer'],
    message: 'domain is framework-free',
  },
  copyEntryPoint,
]

const storeForbidden = [
  { group: layer('ui'), message: 'store must not import ui' },
  {
    group: ['react', 'react-dom', 'react/*', 'react-dom/*'],
    message: 'the store is plain state; React belongs to the ui layer',
  },
  copyEntryPoint,
]

const persistenceForbidden = [
  { group: layer('store'), message: 'persistence must not import store' },
  { group: layer('ui'), message: 'persistence must not import ui' },
  {
    group: ['react', 'react-dom', 'react/*', 'react-dom/*'],
    message: 'persistence is plain storage; React belongs to the ui layer',
  },
  copyEntryPoint,
]

const uiForbidden = [
  {
    group: layer('persistence'),
    message: 'ui reaches persistence only through store actions',
  },
  copyEntryPoint,
]

export default tseslint.config(
  // Local worktrees are each a whole copy of this repository, so without ignoring them
  // every file is linted once per worktree. token-service is a Cloudflare
  // Worker outside tsconfig, which the type-checked rules below cannot read.
  {
    ignores: [
      'dist',
      'dev-dist',
      'coverage',
      'node_modules',
      'docs',
      'scripts',
      'src-tauri',
      'token-service',
      '.*/worktrees',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  ...tseslint.configs.stylisticTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        projectService: { allowDefaultProject: ['vite.config.ts'] },
        tsconfigRootDir: import.meta.dirname,
      },
      globals: { ...globals.browser, ...globals.es2023 },
    },
  },
  {
    files: ['src/**/*.{ts,tsx}', 'tests/**/*.{ts,tsx}'],
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
      '@typescript-eslint/switch-exhaustiveness-check': [
        'error',
        { considerDefaultExhaustiveForUnions: false, requireDefaultForNonUnion: true },
      ],
      '@typescript-eslint/consistent-type-definitions': ['error', 'type'],
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
    },
  },
  {
    files: ['src/domain/**/*.{ts,tsx}'],
    rules: { 'no-restricted-imports': ['error', { patterns: domainForbidden }] },
  },
  {
    files: ['src/store/**/*.{ts,tsx}'],
    rules: { 'no-restricted-imports': ['error', { patterns: storeForbidden }] },
  },
  {
    // The gradebook document is a set of entity maps keyed by id. Removing an entity
    // means deleting its key, so dynamic delete is the intended operation here.
    files: ['src/store/actions/**/*.ts'],
    rules: { '@typescript-eslint/no-dynamic-delete': 'off' },
  },
  {
    files: ['src/persistence/**/*.{ts,tsx}'],
    rules: { 'no-restricted-imports': ['error', { patterns: persistenceForbidden }] },
  },
  {
    files: ['src/ui/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': ['error', { patterns: uiForbidden }],
      // The browser's own tooltip is not the app's to style. A `title` attribute has no
      // size, colour, delay or line breaks the design system can reach, and it never
      // appears on a touchscreen or on a control that is switched off -- which is how
      // fifty-one of them drifted apart from each other and from everything around them.
      // HoverHint is the one surface; docs/copy.md says what a hover may carry.
      //
      // Only on a DOM element: `title` is also the name of a prop on Empty, PageHeader,
      // Block and the rest, and those are headings rather than hovers.
      'no-restricted-syntax': [
        'error',
        {
          selector: 'JSXOpeningElement[name.name=/^[a-z]/] > JSXAttribute[name.name="title"]',
          message: 'use HoverHint rather than a title attribute; see docs/copy.md',
        },
      ],
    },
  },
  {
    // After the four layer blocks, so this replaces their no-restricted-imports rather
    // than merging with it: inside src/copy the relative imports are the point.
    files: ['src/copy/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: copyForbidden }],
      // Markup belongs to the component. A string with a tag in it can be neither
      // translated nor styled; docs/copy.md describes the parts form used instead.
      'no-restricted-syntax': [
        'error',
        { selector: 'JSXElement', message: 'copy holds words; markup belongs in the component' },
        { selector: 'JSXFragment', message: 'copy holds words; markup belongs in the component' },
      ],
    },
  },
  {
    // Vendored shadcn components export variant helpers next to their component.
    files: ['src/ui/components/ui/**/*.tsx'],
    rules: { 'react-refresh/only-export-components': 'off' },
  },
  {
    // Ambient declarations add to types another package already declared, and only an
    // interface merges. A type alias here would not augment ImportMetaEnv, it would
    // collide with it.
    files: ['src/**/*.d.ts'],
    rules: { '@typescript-eslint/consistent-type-definitions': 'off' },
  },
  {
    files: ['vite.config.ts'],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['eslint.config.js'],
    languageOptions: { globals: globals.node },
    extends: [tseslint.configs.disableTypeChecked],
  },
  prettier,
)
