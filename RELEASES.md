# Releases

`vX.Y.Z` tags are releases. This file configures the release skill.

## Version locations

- `package.json`: `"version": "X.Y.Z",`
- `package-lock.json`: written by `npm install --package-lock-only --ignore-scripts --no-audit --no-fund`

## Workflow

1. Working tree clean.
2. `npm run check` and `npm run test:smoke` pass.
3. `/release patch`, `minor`, `major` or `X.Y.Z`.
4. Push `master` and the tag by hand.
5. `publish.yml` runs on the tag and stages the version on npm.
6. Approve the staged version on npmjs.com.
