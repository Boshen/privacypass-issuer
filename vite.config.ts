import cloudflare from '@cloudflare/oxlint-config/vite-plus';
import { cloudflareTest } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vite-plus';

export default defineConfig({
	// The npm scripts call these tasks.
	run: {
		tasks: {
			// Bundling does not report type errors.
			'check:types': 'vp check --no-fmt --no-lint',
			// Not cached: it reads the Git state and can create a Sentry release.
			'build:worker': {
				command: 'node scripts/cli.js build',
				dependsOn: ['check:types'],
				cache: false,
			},
			// Runs last: it writes a tracked file, and a changed file adds `.next` to the release name.
			'build:types': {
				command:
					'dts-bundle-generator --project tsconfig.types.json --inline-declare-global -o dist/types/index.d.ts src/index.ts',
				dependsOn: ['build:worker'],
			},
			// The tests also load `dist/worker.mjs`.
			'test:worker': { command: 'vp test run', dependsOn: ['build:types'], cache: false },
		},
	},
	plugins: [
		cloudflareTest({
			wrangler: { configPath: './wrangler.toml' },
			miniflare: {
				r2Persist: true,
				compatibilityDate: '2025-03-10',
				compatibilityFlags: ['nodejs_compat'],
				r2Buckets: ['ISSUANCE_KEYS'],
				bindings: {
					LOGGING_SHIM_TOKEN: '',
					WSHIM_ENDPOINT: 'https://example.com',
					VERSION_METADATA: '',
					RELEASE: '',
					MINIMUM_FRESHEST_KEYS: 1,
					ENVIRONMENT: 'dev',
					SERVICE: 'unit-tests',
					KEY_NOT_BEFORE_DELAY_IN_MS: '0',
					DIRECTORY_CACHE_MAX_AGE_SECONDS: '0',
					USE_CACHE_API: 'true',
					KEY_LIFESPAN_IN_MS: '0',
					KEY_BACKUP_WF: {},
				},
			},
		}),
	],
	test: {
		// The Workers test plugin loses the source maps of files from Vitest's module cache, so failures
		// would point at the wrong line.
		fsModuleCache: false,
		include: ['test/**/*.test.ts'],
		setupFiles: ['./test/vitest.setup.ts'],
		// The sjcl build in blindrsa-ts is an ES module that also assigns `module.exports` if it exists.
		injectCjsGlobals: false,
		// toucan-js loads localforage, which finds no browser storage in Workers and rejects on load.
		// Vitest 3 did not report this rejection.
		onUnhandledError(error) {
			return error.message !== 'No available storage method found.';
		},
	},
	fmt: {
		semi: true,
		printWidth: 100,
		singleQuote: true,
		quoteProps: 'consistent',
		trailingComma: 'es5',
		arrowParens: 'avoid',
		useTabs: true,
		tabWidth: 2,
		sortPackageJson: false,
		// Same scope as before: root JSON files and the JavaScript and TypeScript sources.
		ignorePatterns: ['dist/**', '**/*.{md,toml,yaml,yml}', 'test/**/*.json'],
	},
	lint: {
		extends: [cloudflare],
		env: cloudflare.env,
		jsPlugins: [{ name: 'vite-plus', specifier: 'vite-plus/oxlint-plugin' }],
		// The tests were not linted before and do not pass a type check yet.
		ignorePatterns: [...cloudflare.ignorePatterns, 'dist/**', 'test/**'],
		rules: {
			'vite-plus/prefer-vite-plus-imports': 'error',

			// Carried over from the previous ESLint config; the preset does not set these.
			'eslint/no-array-constructor': 'error',
			'eslint/no-loss-of-precision': 'error',
			// Oxlint ignores variables with a `_` prefix by default. `^$` matches no name.
			'eslint/no-unused-vars': [
				'error',
				{ argsIgnorePattern: '^_', varsIgnorePattern: '^$', caughtErrors: 'none' },
			],
			'eslint/prefer-rest-params': 'error',
			'eslint/prefer-spread': 'error',
			'typescript/ban-ts-comment': 'error',
			'typescript/no-duplicate-enum-values': 'error',
			'typescript/no-extra-non-null-assertion': 'error',
			'typescript/no-misused-new': 'error',
			'typescript/no-namespace': 'error',
			// `ban-types` also reported `{}` inside intersections such as `T & {}`.
			'typescript/no-restricted-types': [
				'error',
				{ types: { '{}': 'Use `object`, `unknown` or `Record<string, never>`.' } },
			],
			'typescript/no-non-null-asserted-optional-chain': 'error',
			'typescript/no-this-alias': 'error',
			'typescript/no-unnecessary-type-constraint': 'error',
			'typescript/no-unsafe-declaration-merging': 'error',
			'typescript/no-unsafe-function-type': 'error',
			'typescript/no-wrapper-object-types': 'error',
			'typescript/prefer-as-const': 'error',
			'typescript/triple-slash-reference': 'error',

			// Style only. Fixing these would change many lines of a security-sensitive Worker.
			'eslint/curly': 'off',
			'eslint/object-shorthand': 'off',
			'typescript/array-type': 'off',
			'unicorn/catch-error-name': 'off',
			'unicorn/numeric-separators-style': 'off',
			'unicorn/prefer-at': 'off',
			'unicorn/prefer-import-meta-properties': 'off',
			'unicorn/prefer-node-protocol': 'off',
			'unicorn/prefer-number-properties': 'off',
			'unicorn/prefer-optional-catch-binding': 'off',
			'unicorn/prefer-string-replace-all': 'off',

			// The R2 cache, its retry proxy and the metrics registry use `Reflect` and untyped values.
			// Typing them needs its own review.
			'quality/no-reflect-apply': 'off',
			'quality/no-reflect-get': 'off',
			'quality/no-unknown-returns': 'off',
			'quality/no-unsafe-dictionary-type': 'off',
			'typescript/no-non-null-assertion': 'off',
			'typescript/no-unnecessary-type-assertion': 'off',
			'typescript/no-unsafe-argument': 'off',
			'typescript/no-unsafe-assignment': 'off',
			'typescript/no-unsafe-call': 'off',
			'typescript/no-unsafe-member-access': 'off',
			'typescript/no-unsafe-return': 'off',
			'typescript/no-unsafe-type-assertion': 'off',
			'typescript/use-unknown-in-catch-callback-variable': 'off',

			// The R2 cache checks for `Date` and `Uint8Array` when it serializes values.
			'@nkzw/no-instanceof': 'off',

			// Would change the errors that the key backup workflow throws.
			'eslint/preserve-caught-error': 'off',

			// `asyncRetries` reads its loop counter after the loop.
			'eslint/no-useless-assignment': 'off',
		},
	},
});
