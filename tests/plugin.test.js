const Module = require("module");
const orig = Module._load;
Module._load = function (req, ...a) { if (req === "obsidian") return { Plugin: class {} }; return orig.call(this, req, ...a); };
const P = require("../main.js");
const files = {
  "Shopping/Shopping List.md": "---\nsort-checked: true\n---\n# Shopping List\n\n- [x] Milk\n- [ ] Eggs\n",
  "06 - Projects/Camping/Packing list.md": "- [x] grill\n- [ ] marshmallows\n",
};
let handler;
const vault = {
  on: (ev, cb) => { handler = cb; return {}; },
  getAbstractFileByPath: (p) => (p in files ? { path: p, extension: "md" } : null),
  read: async (f) => files[f.path],
  modify: async (f, t) => { files[f.path] = t; handler({ path: f.path, extension: "md" }); },
};
const plugin = new P();
plugin.app = { vault, workspace: { getActiveFile: () => null } };
plugin.registerEvent = () => {};
plugin.addCommand = (c) => { plugin.cmd = c; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  await plugin.onload();
  handler({ path: "Shopping/Shopping List.md", extension: "md" });
  handler({ path: "06 - Projects/Camping/Packing list.md", extension: "md" });
  await sleep(900);
  console.log(files["Shopping/Shopping List.md"] === "---\nsort-checked: true\n---\n# Shopping List\n\n- [ ] Eggs\n- [x] Milk\n" ? "PASS flagged note auto-sorted on modify" : "FAIL flagged note: " + JSON.stringify(files["Shopping/Shopping List.md"]));
  console.log(files["06 - Projects/Camping/Packing list.md"] === "- [x] grill\n- [ ] marshmallows\n" ? "PASS note without flag untouched on modify" : "FAIL unflagged note changed");
  plugin.app.workspace.getActiveFile = () => ({ path: "06 - Projects/Camping/Packing list.md", extension: "md" });
  let ran = false;
  plugin.cmd.checkCallback(false);
  await sleep(100);
  console.log(files["06 - Projects/Camping/Packing list.md"] === "- [x] grill\n- [ ] marshmallows\n" ? "PASS command does not sort a note without the flag" : "FAIL command sorted unflagged");
  plugin.onunload();
})();


































