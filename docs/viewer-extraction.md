# ORR Viewer extraction plan

ORR Viewer is planned as a separate project for rendering Open Race Record documents. Open
Race Record remains the authority for document formats, schemas, validation and
document changes. The viewer consumes JSON documents and core results; the core
does not import viewer code, browser APIs or viewer assets.

## Boundary prepared here

The package root still exposes the historical rendering functions for callers
that use `require("open-race-record").renderHTML` or named ESM imports. Those
properties load the viewer only when read. Core-only imports such as
`require("open-race-record").validate` do not load `viewer/` modules. The
dedicated `open-race-record/viewer` entry and component/style paths remain
available during this compatibility period so existing embeds keep working.
Use `open-race-record/data` for core-only ESM imports. Node may evaluate all
named getters on the legacy CommonJS root when creating an ESM namespace.

The extraction can therefore move viewer implementation and assets without
changing core document readers. In the standalone package, the viewer will own
its rendering and component entry points, stylesheets, browser file viewer,
offline pages, tests, documentation and release schedule. The core package can
then remove its compatibility exports and viewer-specific package paths in a
breaking release. Viewer behavior must remain available from the new package
before those aliases are removed.

## Public interfaces

The viewer needs a small, versioned interface to core documents:

- Parsed JSON objects for race, event, season, leaderboard, profile,
  interpretation, catalogue and rules documents.
- A normalization and validation API, including structured errors, when a host
  wants to validate before display. Rendering should still accept ordinary
  parsed JSON and should not require a network request.
- For embedded events and archives, an explicit map of already-resolved member
  documents and a link callback. The viewer must not resolve remote references
  or silently fetch data on its own.
- Use [createChanges, applyChanges and replayHistory](../spec/javascript.md#changes-and-history)
  from `open-race-record/data` for structured comparisons, previews and replay. The viewer can render a patch without a base, preview
  it with a base, and compare two documents by calling this same core logic.
  It should not implement a second patch application algorithm.

The viewer-facing rendering API should remain framework-neutral and usable in
Node without a DOM:

```js
renderHTML(document, options)       // static complete document or selected view
renderTable(board, options)         // one classification, heat or roster
renderLeaderboard(document, options)
leaderboardRows(board, options)     // structured rows for custom renderers
profileModel(document, options)     // structured profile data
renderProfile(document, options)
renderComponent(tag, document, options)
```

Browser enhancement (search, sorting and interactive history) is an optional
viewer entry point layered on static HTML. Web Components, file picking and
offline archive opening also belong to the viewer package. The core's JSON
readers and validators must remain usable in server-side runtimes without a
browser.

## Extraction sequence

1. Copy the existing viewer implementation, component sources, styles, demos,
   examples and viewer-specific tests into the standalone repository. Keep the
   current markup and documented behavior while extraction is reviewed.
2. Replace relative core assumptions with the public core package interface.
   Keep pure rendering independent of browser globals; keep browser file and
   component entry points separate from static rendering.
3. Run the existing rendering, component, file-viewer and offline archive
   checks against the standalone package. Check generated pages and styles for
   references to the old repository paths.
4. Publish the standalone package and document its supported core versions.
   Update embedders and demos to use the new package and paths.
5. Remove root-level viewer compatibility exports and viewer package paths in
   a coordinated core breaking release after downstream users have migrated.

## Checks for a clean boundary

- Importing the core and using readers, validators, schemas or document tools
  must not load viewer modules or require `window`, `document`, a DOM package,
  CSS or browser storage.
- Importing static viewer renderers must not require browser globals.
- Viewer tests exercise only public core interfaces for validation, document
  normalization and change application.
- Both viewer and core can release independently, with compatibility documented
  by package version rather than by a shared repository checkout.
