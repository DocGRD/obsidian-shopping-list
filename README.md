# Shopping List

Shopping List is a small Obsidian plugin for Glenn's vault. In a note that opts in, it moves checked tasks below the unchecked tasks in the same group, so the things still needed stay at the top.

## Turn sorting on for a note

Add `sort-checked: true` to the note's front matter:

```markdown
---
sort-checked: true
---

- [ ] Milk
- [x] Eggs
```

- A note without the flag is never changed by the plugin.
- `sort-checked: false`, or removing the line, turns sorting off again.
- `Shopping/Shopping List.md` has the flag.

When a flagged note is edited, the plugin waits a moment and then sorts it. The command **Sort checked tasks down in this note** sorts the active note by hand, if that note has the flag.

## How the sort works

- Only tasks (lines like `- [ ]` or `- [x]`) move. `- [x]`, `- [X]` count as checked; any other mark counts as unchecked.
- Sorting happens only among siblings: tasks at the same indentation under the same parent. A checked item moves below the unchecked siblings in its own group and never leaves its store, aisle, or parent item.
- An item's indented children move with it.
- The order stays the same within the unchecked siblings and within the checked siblings.
- Lines that are not tasks, such as plain bullets (`- Weis`), headings, text, and blank lines, stay where they are and split the list into groups. Tasks do not move across them.
- Front matter and fenced code blocks are never reordered.
- Tabs and spaces can be mixed. A tab counts as 4 spaces when the plugin works out indentation.

Example, with stores, aisles, and items:

```markdown
- Weis
  - Dairy
    - [x] Milk
    - [ ] Heavy cream
```

becomes

```markdown
- Weis
  - Dairy
    - [ ] Heavy cream
    - [x] Milk
```

## Install

1. Copy `main.js` and `manifest.json` into the vault folder `.obsidian/plugins/dewar-shopping-list/`.
2. In Obsidian, open **Settings → Community plugins**, turn off Restricted mode if it is on, and enable **Shopping List**.

## Tests

```bash
node tests/sort.test.js
node tests/plugin.test.js
```

The tests stub the `obsidian` module, so they need only Node.js. `tests/fixtures/camping-packing-list.md` is a copy of the structure of the vault's camping packing list, used to check nested sorting.

## License

MIT
