# Saved Projects isolation

[The identity contract](STUDIO_IDENTITY.md) makes first-time initialization and
private product IDs/prefixes mandatory; editor builds validate the identity.

Saved Projects, autosave and the last-open project use IndexedDB database
`studio-projects.v2:<encodeURIComponent(studio.config.json.id)>`, store `kv`.
The configuration is embedded by the normal Studio build. Different product IDs
cannot list, restore, overwrite or delete each other's saved projects, even on
the same browser origin and with identical project IDs. This also applies to
the memory fallback when IndexedDB is unavailable. URL, query, HTML filename,
display name and adapter changes do not change the product's storage identity.

Give each derived Studio a **unique, stable** kebab-case `studio.config.json.id`
before its first build (for TemplateProject consumers the file is
`template-project/studio/studio.config.json`). `tools/new_game.mjs` sets this ID.
When cloning a template manually, changing titles or `project.config.json` alone
is insufficient. Copies of the same product intentionally share its ID. Changing
the ID later opens a different store; it does not migrate the previous one.
Namespaces isolate normal application operations; they are not an access-control
boundary against other JavaScript on the same origin.

New project files include `studioId`; importing a tagged file from another
Studio is rejected. Untagged project files of the current product's format can
still be imported explicitly. Plain level import retains its existing adapter
validation. Browser Saved Projects never scans another product's database.

## Existing data and recovery

Old builds used a fixed database name embedded in `persist.js`: `studio-core`
in Core, `template-project` in TemplateProject, or another branding replacement
in a derived Studio. These databases can contain mixed products and have no
reliable owner metadata. The upgrade does **not** read, migrate, delete or clear
them. The new Saved Projects list initially appears empty.

Before upgrading, use the original Studio to open each verified project and
download its project JSON. In the updated matching Studio, explicitly open that
file, check its contents, then save it. Do not bulk-import the shared old store.
Do not clear browser site data before recovery. Use the same browser profile
and origin as the original Studio.

If the original build is unavailable, the following read-only DevTools snippet
downloads existing snapshots without modifying the old database. Set `legacyDb`
to the known old database name and `wantedId` to a project you have inspected in
DevTools Application > IndexedDB. Only run it on that original origin/profile.
It does not assign ownership; inspect the JSON and import into the matching
Studio. With no matching database/record it stops without creating a store.

```js
const legacyDb = 'template-project';
const wantedId = 'REPLACE_WITH_VERIFIED_PROJECT_ID';
if (!(await indexedDB.databases()).some((d) => d.name === legacyDb))
  throw new Error('Legacy database not found on this origin/profile');
const db = await new Promise((resolve, reject) => {
  const r = indexedDB.open(legacyDb);
  r.onsuccess = () => resolve(r.result);
  r.onerror = () => reject(r.error);
});
let snapshot;
try {
  snapshot = await new Promise((resolve, reject) => {
    const r = db.transaction('kv').objectStore('kv').get('project:' + wantedId);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
} finally { db.close(); }
if (!snapshot?.level) throw new Error('Project not found');
const url = URL.createObjectURL(new Blob([JSON.stringify(snapshot)], { type: 'application/json' }));
const a = document.createElement('a');
a.href = url; a.download = 'recovered-project.json'; a.click();
setTimeout(() => URL.revokeObjectURL(url), 10000);
```

Regression: `node tools/tests/persist_test.mjs` uses real browser IndexedDB and
the production persistence module for two identities on one origin. It covers
colliding project IDs, list/load/delete/restore, reload and URL changes, preservation
of the legacy store, tagged file rejection, explicit legacy import and fallback.
