# Releasing Open Race Record

The [Publish to npm](https://github.com/robertgentel/open-race-record/actions/workflows/publish.yml)
workflow runs every check, packs the package and publishes that exact archive with
provenance. It uses npm trusted publishing, so no npm token is needed.

## Prepare

1. Set the version in `package.json` and `package-lock.json`, and in `VERSION` in
   `viewer/orr-view.js`. Run `npm run demo` to refresh the generated files.
2. Head the [changelog](../CHANGELOG.md) section `## X.Y.Z` with nothing else on the
   line. The workflow stops if that heading is missing.
3. For a new format version, run `node tools/publish-schemas.js --release` and commit
   `schema/published.json`. This records the checksums of its [schemas](#schema-addresses).
4. Merge to `main` and wait for **Check ORR** to pass.

## Publish

1. Open the workflow, choose **Run workflow** on `main`, enter the version without
   a `v` and leave **Publish to npm** unticked. This rehearses the release.
2. Run it again with **Publish to npm** ticked.

With the GitHub command line, the publishing run is one command.

```sh
gh workflow run publish.yml --repo robertgentel/open-race-record --ref main -f version=0.11.0 -f publish=true
```

## Afterwards

1. Check that `npm view open-race-record version` prints the new version.
2. Tag the released commit `vX.Y.Z` and paste the changelog section into a GitHub release.
3. Update applications using an exact version, then follow the
   [draft release checklist](../spec/roadmap-1.0.md#before-each-draft-release).

A published version can never be replaced. Fix a mistake in the next patch version
and run `npm deprecate open-race-record@X.Y.Z "Use X.Y.Z+1"` if people should avoid the old one.

## Schema addresses

Each format version's schemas are served by GitHub Pages at
`https://robertgentel.github.io/open-race-record/schema/VERSION/`, from the copies in `schema/VERSION/`.

- A new format version needs the new number in the `$id` of each hand-written schema in `schema/`. Then run
  `node tools/build-profiles.js`, `node tools/build-schema.js` and `node tools/publish-schemas.js`.
- While a version is unreleased, run `node tools/publish-schemas.js` after any schema change.
- `--release` records the version in `schema/published.json`. From then on its copy never changes. `npm test`
  fails if a recorded file no longer matches, or if a schema in `schema/` changes without a new format version.
- The copies are not part of the npm package.

## One package or several

ORR ships as one package with separate entry points. That is the recommendation until 1.0.

| Option | For | Against |
|---|---|---|
| **One package, separate entry points** (today) | One version to pin. `open-race-record/data` never loads the viewer. Changes and History are validated by the same schemas as the records they edit. | The download includes viewer pages that a server may never use. |
| Viewer in its own package | The viewer can release without a format version, and the core download shrinks. This is the [extraction plan](viewer-extraction.md). | Two versions to keep compatible, and a breaking release to remove the old paths. |
| Changes and History in their own package | Applications that only read results install less. | Small saving. Every format release would need a matching companion release. |
