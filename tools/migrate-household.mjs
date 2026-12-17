// Dry-migration + backup/restore rehearsal tool (prototype branch only).
// Transforms a legacy flat `items` export into the households/{id} model.
// Dry-run by default. --apply writes ONLY to a Firestore emulator
// (FIRESTORE_EMULATOR_HOST must be set). Production project id is refused
// unless --confirm-production is also given, and even then this tool has
// no production credentials and performs no production write.
import { readFileSync, writeFileSync } from 'node:fs';

export const PRODUCTION_PROJECT_ID = 'family-shopping-list-78e01';
export const HOUSEHOLD_ID = 'pinhas';
export const HOUSEHOLD_NAME = 'משפחת פנחס';

export function normalizeName(name) {
  return String(name || '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
}

// Mapping file: JSON {email: uid} or the private Markdown table
// (| email | ... | uid |). Never commit a real mapping to the repo.
export function parseMapping(text) {
  const t = String(text || '').trim();
  if (t.startsWith('{')) {
    const obj = JSON.parse(t);
    const out = {};
    for (const [k, v] of Object.entries(obj)) out[k.trim().toLowerCase()] = String(v);
    return out;
  }
  const out = {};
  for (const line of t.split('\n')) {
    const cells = line.split('|').map((c) => c.trim()).filter(Boolean);
    if (cells.length >= 2 && cells[0].includes('@')) {
      out[cells[0].toLowerCase()] = cells[cells.length - 1];
    }
  }
  return out;
}

// Backup export format (JSON): {version, exportedAt, projectId,
// collections:{items:[{id,data}],householdActivity:[...],householdPilot:[...],
// householdPilotAccess:[...]}} Timestamps as {__ts: millis} or ISO strings.
export function makeBackup(collections, projectId = 'demo-shopping-list') {
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    projectId,
    collections: {
      items: collections.items || [],
      householdActivity: collections.householdActivity || [],
      householdPilot: collections.householdPilot || [],
      householdPilotAccess: collections.householdPilotAccess || [],
    },
  };
}

export function validateBackup(backup) {
  if (!backup || backup.version !== 1 || !backup.collections) throw new Error('bad_backup');
  const counts = {};
  for (const [name, docs] of Object.entries(backup.collections)) {
    if (!Array.isArray(docs)) throw new Error('bad_backup:' + name);
    const ids = new Set();
    for (const d of docs) {
      if (!d.id || typeof d.data !== 'object' || d.data === null) throw new Error('bad_doc:' + name);
      if (ids.has(d.id)) throw new Error('dup_id:' + name + ':' + d.id);
      ids.add(d.id);
    }
    counts[name] = docs.length;
  }
  return counts;
}

function uidFor(mapping, email) {
  if (!email) return null;
  return mapping[String(email).trim().toLowerCase()] || null;
}

// Pure transform. Returns {writes:[{path,data}], counts, warnings}.
// Idempotent: deterministic paths/ids, re-running yields the same writes.
export function transformLegacyToHousehold(backup, mapping, adminEmail) {
  validateBackup(backup);
  const adminUid = uidFor(mapping, adminEmail);
  if (!adminUid) throw new Error('admin_not_in_mapping');
  const writes = [];
  const warnings = [];
  const counts = { lists: 0, items: 0, purchases: 0, members: 0, activityKeptInBackup: 0 };
  const now = backup.exportedAt || new Date().toISOString();

  writes.push({ path: `admins/${adminUid}`, data: { active: true, minAuthTime: 0 } });
  writes.push({
    path: `households/${HOUSEHOLD_ID}`,
    data: { name: HOUSEHOLD_NAME, nameKey: normalizeName(HOUSEHOLD_NAME), active: true, createdByUid: adminUid, createdAt: now },
  });
  writes.push({
    path: `householdNames/${normalizeName(HOUSEHOLD_NAME)}`,
    data: { householdId: HOUSEHOLD_ID, createdAt: now },
  });
  for (const [email, uid] of Object.entries(mapping)) {
    writes.push({
      path: `households/${HOUSEHOLD_ID}/members/${uid}`,
      data: { uid, emailLower: email, role: uid === adminUid ? 'owner' : 'member', active: true },
    });
    counts.members++;
  }

  for (const doc of backup.collections.items || []) {
    const d = { ...doc.data };
    const kind = d.kind || 'item';
    if (kind === 'list') {
      const createdByUid = d.createdByUid || uidFor(mapping, d.createdBy) || adminUid;
      writes.push({ path: `households/${HOUSEHOLD_ID}/lists/${doc.id}`,
        data: { ...d, name: d.name || d.text || doc.id, archived: Boolean(d.archived), createdByUid } });
      counts.lists++;
    } else if (kind === 'purchase') {
      const byUid = d.byUid || uidFor(mapping, d.by) || uidFor(mapping, d.createdBy) || adminUid;
      writes.push({ path: `households/${HOUSEHOLD_ID}/purchases/${doc.id}`,
        data: { ...d, byUid, items: Array.isArray(d.items) ? d.items : [], count: d.count ?? (d.items?.length || 0) } });
      counts.purchases++;
    } else {
      const createdByUid = d.createdByUid || uidFor(mapping, d.createdBy);
      if (!createdByUid) warnings.push(`item ${doc.id}: creator not in mapping, kept without createdByUid`);
      writes.push({ path: `households/${HOUSEHOLD_ID}/items/${doc.id}`,
        data: { ...d, listId: d.listId || 'main', ...(createdByUid ? { createdByUid } : {}) } });
      counts.items++;
    }
  }
  // householdActivity + pilot docs stay in the backup / legacy collections
  // during transition (rollback source); they are not copied into the
  // household model, whose rules have no activity subcollection.
  counts.activityKeptInBackup = (backup.collections.householdActivity || []).length;
  return { writes, counts, warnings };
}

// Rollback plan: legacy collections + legacy rules are the rollback source.
export function rollbackPlan(backup) {
  const counts = validateBackup(backup);
  return {
    steps: [
      'Republish previous Firestore rules (saved backup file) in Console.',
      'Redeploy previous client (main) / bump service-worker cache.',
      'Legacy items/householdActivity were never deleted during migration; verify counts match backup.',
      'Disable admins/{uid} (active:false) to stop management screens.',
      'Only after Ehud approves stability: clean up households model / legacy data.',
    ],
    legacyCounts: counts,
  };
}

export function sampleBackup() {
  const b = makeBackup({
    items: [
      { id: 'main', data: { kind: 'list', name: 'הרשימה הראשית', text: 'הרשימה הראשית', archived: false, createdBy: 'ehud.pinhas2@gmail.com', createdAt: '2026-12-02T00:00:00.000Z' } },
      { id: 'list2', data: { kind: 'list', name: 'שבת', text: 'שבת', archived: true, createdBy: 'ayala@pinhas.shoppinglist', createdAt: '2026-12-04T00:00:00.000Z' } },
      { id: 'item1', data: { text: 'חלב', done: false, listId: 'main', cat: 'מוצרי חלב', createdBy: 'ayala@pinhas.shoppinglist', createdAt: '2026-12-04T00:00:00.000Z' } },
      { id: 'item2', data: { text: 'לחם', done: true, listId: 'main', createdBy: 'unknown@example.com', createdAt: '2026-12-04T00:00:00.000Z' } },
      { id: 'item3', data: { text: 'יין', done: false, listId: 'list2', createdBy: 'ehud.pinhas2@gmail.com', createdAt: '2026-12-05T00:00:00.000Z' } },
      { id: 'pur1', data: { kind: 'purchase', listId: 'main', listName: 'הרשימה הראשית', items: [{ text: 'ביצים' }], count: 1, by: 'talmor@pinhas.shoppinglist', text: 'קנייה', createdAt: '2026-12-06T00:00:00.000Z' } },
    ],
    householdActivity: [{ id: 'act1', data: { text: 'demo', byUid: 'demo', createdAt: '2026-12-06T00:00:00.000Z' } }],
    householdPilot: [{ id: 'blank', data: { demo: true } }],
    householdPilotAccess: [],
  });
  b.exportedAt = '2026-12-17T00:00:00.000Z';
  return b;
}

async function applyToEmulator(writes, projectId) {
  const host = process.env.FIRESTORE_EMULATOR_HOST;
  if (!host) throw new Error('apply_requires_emulator_host');
  for (const w of writes) {
    const url = `http://${host}/v1/projects/${projectId}/databases/(default)/documents/${w.path.split('/').map(encodeURIComponent).join('/')}`;
    const fields = {};
    for (const [k, v] of Object.entries(w.data)) fields[k] = toValue(v);
    const res = await fetch(url, { method: 'PATCH', headers: { 'content-type': 'application/json', authorization: 'Bearer owner' }, body: JSON.stringify({ fields }) });
    if (!res.ok) throw new Error('emulator_write_failed:' + w.path + ':' + res.status);
  }
}
function toValue(v) {
  if (v === null) return { nullValue: null };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === 'string') return { stringValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(toValue) } };
  if (typeof v === 'object') return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, toValue(x)])) } };
  return { stringValue: String(v) };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const get = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : null; };
  const apply = args.includes('--apply');
  const projectId = get('--project') || 'demo-shopping-list';
  if (projectId === PRODUCTION_PROJECT_ID && !args.includes('--confirm-production')) {
    console.error('Refusing production project without --confirm-production. No write performed.');
    process.exit(2);
  }
  if (apply && projectId === PRODUCTION_PROJECT_ID) {
    console.error('This rehearsal tool never writes to production. Use the approved production runbook.');
    process.exit(2);
  }
  const backup = get('--backup') ? JSON.parse(readFileSync(get('--backup'), 'utf8')) : sampleBackup();
  const mapping = get('--mapping') ? parseMapping(readFileSync(get('--mapping'), 'utf8'))
    : { 'ehud.pinhas2@gmail.com': 'demo-admin', 'ayala@pinhas.shoppinglist': 'demo-ayala', 'talmor@pinhas.shoppinglist': 'demo-talmor' };
  const { writes, counts, warnings } = transformLegacyToHousehold(backup, mapping, 'ehud.pinhas2@gmail.com');
  console.log(JSON.stringify({ mode: apply ? 'apply-emulator' : 'dry-run', projectId, counts, writes: writes.length, warnings, rollback: rollbackPlan(backup).steps.length }, null, 2));
  if (get('--out')) writeFileSync(get('--out'), JSON.stringify({ writes, counts, warnings }, null, 2));
  if (apply) { await applyToEmulator(writes, projectId); console.log('Applied to emulator:', writes.length, 'writes'); }
}
