const { Plugin } = require("obsidian");

// Front matter flag that turns sorting on for a note:
//   ---
//   sort-checked: true
//   ---
const FLAG = "sort-checked";
const LIST_ITEM = /^([ \t]*)(?:[-*+]|\d{1,9}[.)])(?:[ \t]+|$)(.*)$/;
const TASK = /^\[([^\]\n])\](?:[ \t]|$)/;
const FENCE = /^[ \t]*(`{3,}|~{3,})/;
const TAB_SIZE = 4;

function indentWidth(ws) {
  let col = 0;
  for (const ch of ws) {
    if (ch === "\t") col += TAB_SIZE - (col % TAB_SIZE);
    else col += 1;
  }
  return col;
}

// Returns true when the note starts with a YAML front matter block that sets
// sort-checked to true (also accepts "true", yes, on).
function hasSortFlag(text) {
  const lines = text.replace(/^\uFEFF/, "").split("\n");
  if (!lines.length || lines[0].replace(/\r$/, "").trim() !== "---") return false;
  let end = -1;
  for (let i = 1; i < lines.length; i++) {
    const t = lines[i].replace(/\r$/, "").trim();
    if (t === "---" || t === "...") { end = i; break; }
  }
  if (end < 0) return false;
  for (let i = 1; i < end; i++) {
    const line = lines[i].replace(/\r$/, "");
    const m = line.match(/^sort-checked\s*:\s*(.*?)\s*$/);
    if (m) {
      const v = m[1].replace(/^["']|["']$/g, "").trim().toLowerCase();
      return v === "true" || v === "yes" || v === "on";
    }
  }
  return false;
}

function frontMatterEnd(lines) {
  if (!lines.length || lines[0].replace(/^\uFEFF/, "").replace(/\r$/, "").trim() !== "---") return 0;
  for (let i = 1; i < lines.length; i++) {
    const t = lines[i].replace(/\r$/, "").trim();
    if (t === "---" || t === "...") return i + 1;
  }
  return 0;
}

// Sort checked tasks below unchecked sibling tasks, within each group of
// siblings only. A task carries its indented children with it. Non-task lines
// (plain bullets, headings, text, blank lines, code) stay where they are and
// act as boundaries between groups.
function sortCheckedTasks(text) {
  const lines = text.split("\n");
  const start = frontMatterEnd(lines);
  const head = lines.slice(0, start);
  const body = lines.slice(start);

  const root = { indent: -1, entries: [] };
  const stack = [root];
  let fence = null;

  for (const line of body) {
    const bare = line.replace(/\r$/, "");
    const top = () => stack[stack.length - 1];
    const fm = bare.match(FENCE);
    if (fence) {
      top().entries.push({ kind: "raw", line });
      if (fm && bare.trim().startsWith(fence)) fence = null;
      continue;
    }
    if (fm) {
      fence = fm[1][0].repeat(fm[1].length);
      // A fence is a boundary; attach it at the level of its indentation.
      const ind = indentWidth(bare.match(/^[ \t]*/)[0]);
      while (stack.length > 1 && top().indent >= ind) stack.pop();
      top().entries.push({ kind: "raw", line });
      continue;
    }
    const lm = bare.match(LIST_ITEM);
    if (lm) {
      const ind = indentWidth(lm[1]);
      while (stack.length > 1 && top().indent >= ind) stack.pop();
      const tm = lm[2].match(TASK);
      const node = {
        kind: "item",
        line,
        indent: ind,
        task: tm ? tm[1].toLowerCase() === "x" : null,
        entries: [],
      };
      top().entries.push(node);
      stack.push(node);
      continue;
    }
    if (bare.trim() === "") {
      // A blank line is a boundary between siblings at its own indentation.
      const ind = indentWidth(bare.match(/^[ \t]*/)[0]);
      while (stack.length > 1 && top().indent >= ind) stack.pop();
      top().entries.push({ kind: "raw", line });
      continue;
    }
    const ind = indentWidth(bare.match(/^[ \t]*/)[0]);
    while (stack.length > 1 && top().indent >= ind) stack.pop();
    top().entries.push({ kind: "raw", line });
  }

  let changed = false;
  const isTask = (e) => e.kind === "item" && e.task !== null;

  function sortEntries(entries) {
    const out = entries.slice();
    let i = 0;
    while (i < out.length) {
      if (!isTask(out[i])) {
        i++;
        continue;
      }
      let j = i;
      while (j < out.length && isTask(out[j])) j++;
      const run = out.slice(i, j);
      const ordered = run
        .map((node, index) => ({ node, index }))
        .sort((a, b) => {
          if (a.node.task !== b.node.task) return a.node.task ? 1 : -1;
          return a.index - b.index;
        })
        .map((x) => x.node);
      for (let k = 0; k < run.length; k++) {
        if (ordered[k] !== run[k]) changed = true;
        out[i + k] = ordered[k];
      }
      i = j;
    }
    for (const e of out) if (e.kind === "item") e.entries = sortEntries(e.entries);
    return out;
  }

  function emit(entries, out) {
    for (const e of entries) {
      if (e.kind === "raw") out.push(e.line);
      else {
        out.push(e.line);
        emit(e.entries, out);
      }
    }
  }

  const sorted = sortEntries(root.entries);
  if (!changed) return text;
  const out = [];
  emit(sorted, out);
  return head.concat(out).join("\n");
}

module.exports = class ShoppingListPlugin extends Plugin {
  async onload() {
    this.sorting = false;
    this.timers = new Map();
    this.registerEvent(
      this.app.vault.on("modify", (file) => {
        if (!file || this.sorting || file.extension !== "md") return;
        this.schedule(file);
      })
    );
    this.addCommand({
      id: "sort-checked-tasks",
      name: "Sort checked tasks down in this note",
      checkCallback: (checking) => {
        const file = this.app.workspace.getActiveFile();
        if (!file || file.extension !== "md") return false;
        if (!checking) this.sortFile(file);
        return true;
      },
    });
  }

  onunload() {
    for (const t of this.timers.values()) clearTimeout(t);
    this.timers.clear();
  }

  schedule(file) {
    const key = file.path;
    if (this.timers.has(key)) clearTimeout(this.timers.get(key));
    this.timers.set(
      key,
      setTimeout(() => {
        this.timers.delete(key);
        this.sortFile(file);
      }, 350)
    );
  }

  async sortFile(file) {
    if (this.sorting) return;
    const current = this.app.vault.getAbstractFileByPath(file.path);
    if (!current) return;
    const text = await this.app.vault.read(current);
    if (!hasSortFlag(text)) return;
    const next = sortCheckedTasks(text);
    if (next === text) return;
    this.sorting = true;
    try {
      await this.app.vault.modify(current, next);
    } finally {
      setTimeout(() => {
        this.sorting = false;
      }, 400);
    }
  }
};

module.exports.sortCheckedTasks = sortCheckedTasks;
module.exports.hasSortFlag = hasSortFlag;
module.exports.FLAG = FLAG;
