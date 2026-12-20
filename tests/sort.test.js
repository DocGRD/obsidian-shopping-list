const Module = require("module");
const orig = Module._load;
Module._load = function (req, ...a) {
  if (req === "obsidian") return { Plugin: class {} };
  return orig.call(this, req, ...a);
};
const fs = require("fs");
const path = require("path");
const { sortCheckedTasks, hasSortFlag } = require("../main.js");

let pass = 0, fail = 0;
function eq(name, actual, expected) {
  if (actual === expected) { pass++; console.log("PASS", name); }
  else {
    fail++;
    console.log("FAIL", name);
    console.log("--- expected\n" + JSON.stringify(expected));
    console.log("--- actual\n" + JSON.stringify(actual));
  }
}
function ok(name, cond) { if (cond) { pass++; console.log("PASS", name); } else { fail++; console.log("FAIL", name); } }

const flat = "# Shopping List\n\n- [x] Milk\n- [ ] Eggs\n- [x] Bread\n- [ ] Butter\n\nPast trips\n";
eq("flat shopping list", sortCheckedTasks(flat), "# Shopping List\n\n- [ ] Eggs\n- [ ] Butter\n- [x] Milk\n- [x] Bread\n\nPast trips\n");

const nested = [
  "- Weis", "  - Produce", "    - [x] Tomatoes", "    - [ ] Broccoli",
  "  - Dairy", "    - [ ] Heavy cream", "    - [x] Milk", "    - [ ] Half and half",
  "- Aldi", "  - Aisle 3", "    - [x] Rolls", "    - [ ] Garlic bread", "",
].join("\n");
const nestedExpected = [
  "- Weis", "  - Produce", "    - [ ] Broccoli", "    - [x] Tomatoes",
  "  - Dairy", "    - [ ] Heavy cream", "    - [ ] Half and half", "    - [x] Milk",
  "- Aldi", "  - Aisle 3", "    - [ ] Garlic bread", "    - [x] Rolls", "",
].join("\n");
eq("nested store/aisle/item", sortCheckedTasks(nested), nestedExpected);

const carry = [
  "- [x] Store A", "  - [ ] A1 item",
  "- [ ] Store B", "  - [x] B checked", "  - [ ] B open", "  - [x] B checked 2", "  - [ ] B open 2", "",
].join("\n");
const carryExpected = [
  "- [ ] Store B", "  - [ ] B open", "  - [ ] B open 2", "  - [x] B checked", "  - [x] B checked 2",
  "- [x] Store A", "  - [ ] A1 item", "",
].join("\n");
eq("checked parent moves with children; child stays in aisle", sortCheckedTasks(carry), carryExpected);

ok("flag absent", !hasSortFlag(flat));
ok("flag true", hasSortFlag("---\nsort-checked: true\n---\n" + flat));
ok("flag false", !hasSortFlag("---\nsort-checked: false\n---\n" + flat));
ok("flag in body ignored", !hasSortFlag("# t\nsort-checked: true\n"));
ok("flag quoted", hasSortFlag("---\ntags: x\nsort-checked: \"true\"\n---\n"));
ok("unclosed front matter", !hasSortFlag("---\nsort-checked: true\n"));

const sorted = "- [ ] Eggs\n- [ ] Butter\n- [x] Milk\n- [x] Bread\n";
ok("already sorted unchanged", sortCheckedTasks(sorted) === sorted);
ok("nested already sorted unchanged", sortCheckedTasks(nestedExpected) === nestedExpected);
const stable = "- [ ] b\n- [ ] a\n- [x] d\n- [x] c\n";
ok("stable order preserved", sortCheckedTasks(stable) === stable);

const boundary = "- [x] a\n- [ ] b\n- note\n- [x] c\n- [ ] d\n\n## Next\n- [x] e\n- [ ] f\n";
eq("non-checkbox lines are boundaries", sortCheckedTasks(boundary), "- [ ] b\n- [x] a\n- note\n- [ ] d\n- [x] c\n\n## Next\n- [ ] f\n- [x] e\n");

const fm = "---\nsort-checked: true\ntags:\n  - [x] not a task\n---\n- [x] a\n- [ ] b\n";
eq("front matter untouched", sortCheckedTasks(fm), "---\nsort-checked: true\ntags:\n  - [x] not a task\n---\n- [ ] b\n- [x] a\n");

const code = "- [x] a\n- [ ] b\n```\n- [x] c\n- [ ] d\n```\n";
eq("code fence untouched", sortCheckedTasks(code), "- [ ] b\n- [x] a\n```\n- [x] c\n- [ ] d\n```\n");

const crlf = "- [x] a\r\n- [ ] b\r\n";
eq("CRLF preserved", sortCheckedTasks(crlf), "- [ ] b\r\n- [x] a\r\n");

const camp = fs.readFileSync(path.join(__dirname, "fixtures", "camping-packing-list.md"), "utf8");
const out = sortCheckedTasks(camp);
fs.writeFileSync(path.join(__dirname, "fixtures", "camping-packing-list.sorted.md"), out);
const L = out.split("\n");
const idx = (s) => L.findIndex((l) => l.trim() === s);
ok("camping: same lines, only reordered", camp.split("\n").slice().sort().join("\n") === L.slice().sort().join("\n") && camp.split("\n").length === L.length);
// Independent check: within each run of sibling tasks (same parent, split by
// non-task siblings or blank lines), no unchecked task follows a checked one.
function siblingRunsOrdered(text) {
  const ind = (l) => { let c = 0; for (const ch of l) { if (ch === " ") c++; else if (ch === "\t") c += 4 - (c % 4); else break; } return c; };
  const nodes = [{ id: 0, indent: -1, runs: [[]], kids: [] }];
  const stack = [nodes[0]];
  let next = 1;
  for (const raw of text.split("\n")) {
    const l = raw.replace(/\r$/, "");
    const top = () => stack[stack.length - 1];
    const m = l.match(/^([ \t]*)(?:[-*+]|\d+[.)])(?:[ \t]+|$)(.*)$/);
    if (!m) {
      if (l.trim() === "") {
        const i = ind(l);
        while (stack.length > 1 && top().indent >= i) stack.pop();
        top().runs.push([]);
      }
      continue;
    }
    const i = ind(l);
    while (stack.length > 1 && top().indent >= i) stack.pop();
    const tm = m[2].match(/^\[([^\]])\]/);
    const node = { id: next++, indent: i, runs: [[]], kids: [] };
    if (tm) top().runs[top().runs.length - 1].push(tm[1].toLowerCase() === "x");
    else top().runs.push([]);
    top().kids.push(node);
    nodes.push(node);
    stack.push(node);
  }
  for (const n of nodes) for (const run of n.runs) for (let k = 1; k < run.length; k++) if (run[k - 1] && !run[k]) return false;
  return true;
}
ok("camping: fixture starts out unsorted", !siblingRunsOrdered(camp));
ok("camping: every sibling group ends unchecked-then-checked", siblingRunsOrdered(out));
ok("camping: sorting again changes nothing", sortCheckedTasks(out) === out);

function parents(text) {
  const lines = text.split("\n");
  const res = [];
  const stack = [];
  const ind = (l) => { let c = 0; for (const ch of l) { if (ch === " ") c++; else if (ch === "\t") c += 4 - (c % 4); else break; } return c; };
  for (const l of lines) {
    if (!/^[ \t]*(?:[-*+]|\d+[.)])\s/.test(l)) continue;
    const i = ind(l);
    while (stack.length && stack[stack.length - 1].i >= i) stack.pop();
    res.push(l.trim() + " <= " + (stack.length ? stack[stack.length - 1].t : "ROOT"));
    stack.push({ i, t: l.trim() });
  }
  return res.sort().join("\n");
}
ok("camping: every item keeps its parent", parents(camp) === parents(out));
ok("nested: every item keeps its parent", parents(nested) === parents(sortCheckedTasks(nested)));

const shop = fs.readFileSync(path.join(__dirname, "fixtures", "shopping-list.md"), "utf8");
ok("current shopping list already sorted unchanged", sortCheckedTasks(shop) === shop);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
