# Published standings in ORR 0.15

The synthetic example preserves an out-of-position row, repeated headings, a blank heading and blank cells, `009`, and an unmatched racer with an annotated total. The screenshot is from the ORR viewer at 390 pixels.

![Fictional published standings at 390 pixels](published-tables-390.png)

The conformance cases exercise both standings structures, version checks, invalid column roles and types, row width, and the printed-total warning. Unit tests cover the viewer, wire round trip, redaction with and without a participant column, and explicit row removal.

The published 0.14 reader refuses a 0.15 document before checking its contents. Relabeling that same document as 0.14 also fails because 0.14 does not allow `columns` or `cells`. An original 0.14 standings document passed both readers. The frozen 0.14 schemas and their checksums are byte-for-byte unchanged.

The 0.15 library was packed locally with precompiled validators. Git installs can build those validators in the checkout before packing. The package also includes the validator builder for consumers that install with lifecycle scripts disabled. There was no npm publication.
