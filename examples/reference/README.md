# Reference dataset from the design document

These two files come from the team's design document, written before any code existed:

- `wedding-400.json` is the same fictional wedding, with plain labels such as "Friend 1".
- `expected-results.json` lists four scenarios and their expected outcomes, worked out by hand and enumeration.

`tests/test_reference_dataset.py` runs the solver on this file for every scenario. It checks the status, minimum moves, unchanged and seated counts, and the number of distinct optimal table plans. The plans are counted by a brute-force search that uses only the independent validator, never the solver.
