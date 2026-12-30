# Working in node-dummy-api

A fake REST API generated from one JSON configuration. The [README](README.md) is the pitch: what it does, a quickstart, the models and the API. `--help` lists the commands and their flags, and the schema describes the options.

## Commands

Everything needs Node.js 26 or later, and `npm install` once. Sources and tests run as TypeScript without a build. The published package runs the compiled `dist/`, because Node does not strip types under `node_modules`.

| Command | Does |
| --- | --- |
| `npm run check` | Lint, type check and tests. Run it before a commit |
| `npm test` | The unit, integration and e2e tests. One level: `npm run test:unit`. One file: `node --test src/query.test.ts` |
| `npm run test:smoke` | Builds, then tests the package as it ships. `npm pack` runs it |
| `npm run coverage` | Runs `npm test` with a coverage table, and writes `coverage/lcov.info`. It reports and gates nothing |
| `npm run lint -- --write` | Applies Biome's formatting and safe fixes |
| `npm run typecheck` | Checks types with `tsc` |
| `npm start` | Runs the CLI from `src/`. A command goes after `--`, as in `npm start -- validate` |
| `npm run build` | Compiles `src/` to `dist/`, which is what the package ships |

CI runs `npm run check` and `npm run test:smoke` on every pull request and every push to `master`.

A pushed `v*` tag runs `publish.yml`, which stages that version on npm:

- npm trusts the workflow itself, so no token is stored.
- The version is public once a maintainer approves it on npmjs.com.

[RELEASES.md](RELEASES.md) has the steps of a release.

Enable the commit hook once per clone with `git config --local core.hooksPath .githooks`. It runs `npm run check`, then regenerates `STATS.md` from the Git index and stages it.

## Layout

A configuration becomes a server in four steps, one file each in `src/`:

1. `config.ts` reads the configuration, and `schema.ts` checks it against `schemas/dummyapi.schema.json` and fills in the defaults.
1. `routes.ts` compiles every model once, into a generator and a `Shape`. `model.ts`, `expression.ts` and `arguments.ts` do the parsing.
1. `store.ts` generates the records, referenced routes first.
1. `app.ts` serves them with Hono, and `query.ts` filters, sorts and pages a list.

`cli.ts` holds the commands. `types` renders the shapes in `typescript.ts`, and `check` compares them with a real API in `check.ts` and `drift.ts`.

Only `cli.ts`, `app.ts`, `server.ts` and `schema.ts` import a library. The rest of `src/` knows the generator library as the `Generators` interface in `expression.ts`, and Biome refuses a library import anywhere else.

## Tests

| Level | Lives in | Holds |
| --- | --- | --- |
| Unit | `src/x.test.ts`, beside `x.ts` | The logic of one module. It imports no library: generators come from `test/support/generators.ts` |
| Integration | `test/integration/` | The seams with faker, Hono and the Node server, and the configuration read from disk and environment. Every file in `examples/` is loaded and asked the request its section of `examples/README.md` shows |
| E2E | `test/e2e/` | The CLI as a child process, over a real socket. One test runs the quickstart of the README and expects the answer shown there |
| Smoke | `test/smoke/` | The built package: its files, its command and one request |

- A behavior is held at the lowest level that proves it. A higher level holds the journey, not the details below it.
- A guard is tested with the input it refuses.
- Randomness is seeded, or replaced by the stand-in generators.

## Conventions

- `Shape` is the one description of a model. Types, `check` and relations all read it, so a new feature extends it and adds no second description.
- The schema is the one description of the options, their limits and their defaults. A new option goes there first, in snake_case, with its description.
- `schema.ts` reads the types of the server and query options from the defaults in the schema.
- A change that old configuration files cannot be read under raises `format_version`.
- A configuration problem is an issue with a path, collected into one `ConfigError`. Report every issue you can find, never only the first.
- TypeScript is erasable syntax only: no enums, namespaces or parameter properties. Relative imports end in `.ts`.
- A comment gives a reason, a contract or an edge case. It never repeats the name, the schema or the README.
- A change in behavior updates what describes it in the same commit: the README, the `--help` text or the schema.
- A change a user would notice adds a line to `[Unreleased]` in `CHANGELOG.md`.
- JavaScript and TypeScript use 4 spaces and 140 columns, every other file 2 spaces. Biome reads the indentation from `.editorconfig` but not the line width, so `biome.json` repeats the 140.
- Biome lints Markdown headings and leaves Markdown formatting alone.
- Commit subjects use gitmoji, as in `✨ Add relations with ref`.

## Generated files

- `STATS.md` is written by the commit hook. Never edit it by hand.
- `scripts/code-stats.sh` is a copy of the code-stats skill's helper. Replace it whole, never edit it.
- `dist/` is build output and stays out of Git.
