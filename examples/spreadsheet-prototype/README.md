# BGridSheet experiment

Local, non-published entry: `./BGridSheet`. This prototype deliberately leaves
`beautiful-grid/**`, its exports, and existing BGrid runtime untouched.

The document adapter, A1 reference operations, calculation adapter, clipboard
transactions and React view are separate modules. Formula input uses a persistent
formula bar so an offscreen editing origin does not lose focus or its draft.
The 100 × 12 viewport uses a native table and native scrolling; this experiment
does not claim virtualized spreadsheet performance or complete Excel compatibility.

The adapter permits SUM, AVERAGE, IF and scalar arithmetic/comparisons. Other
functions produce #NAME?. Syntax validation and calculation are separate. Static
cycles produce #CYCLE!, including cycles in an unselected IF branch. Unknown
schema fields/capabilities are rejected on import. Formula results are never
serialized. Cross-instance/external clipboard data is values-only; same-instance
formulas require a matching opaque clipboard token and snapshot. Undo retains
20 transactions. External document replacement clears history/copy state and
preserves an editing draft until the user copies or cancels it.

## Third-party attribution

Calculation uses **fast-formula-parser 1.0.19**, Copyright (c) 2019 Dishu(Lester) Lyu,
licensed under the MIT License. Source: https://github.com/LesterLyu/fast-formula-parser
Its license is in `node_modules/fast-formula-parser/LICENSE`. It is a development
example dependency and is not a runtime dependency of the published BGrid package.
The candidate engine's transitive dependencies and production readiness remain
part of the adoption review before a public spreadsheet entry is released.
