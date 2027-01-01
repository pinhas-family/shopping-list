import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { validateSourceInRepo } from '../tools/check-source-in-repo.mjs';

const repoRoot = new URL('..', import.meta.url).pathname;

function copyRepo() {
  const dir = mkdtempSync(join(tmpdir(), 'source-in-repo-'));
  for (const path of ['package.json', 'AGENTS.md', 'README.md', 'app', 'docs']) {
    cpSync(join(repoRoot, path), join(dir, path), {
      recursive: true,
      filter: (source) => !source.includes('/node_modules') && !source.includes('/dist'),
    });
  }
  return dir;
}

test('מקור React החי נמצא ב-app במאגר והסקריפטים מפנים אליו', () => {
  assert.deepEqual(validateSourceInRepo(repoRoot), []);
});

test('הבדיקה נכשלת אם תיקיית app חסרה', () => {
  const dir = copyRepo();
  try {
    rmSync(join(dir, 'app'), { recursive: true, force: true });
    assert.match(validateSourceInRepo(dir).join('\n'), /חסר קובץ מקור חי במאגר: app\/package\.json/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('הבדיקה נכשלת אם סקריפט בנייה מפנה למקור חיצוני', () => {
  const dir = copyRepo();
  try {
    const packagePath = join(dir, 'package.json');
    const pkg = JSON.parse(readFileSync(packagePath, 'utf8'));
    pkg.scripts.build = 'npm --prefix ../shopping-list-react-ui-prototype run build';
    writeFileSync(packagePath, `${JSON.stringify(pkg, null, 2)}\n`);
    assert.match(validateSourceInRepo(dir).join('\n'), /מפנה למקור חי מחוץ למאגר/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('הבדיקה נכשלת אם חוק check:source הוסר מהמסמכים', () => {
  const dir = copyRepo();
  try {
    const agentsPath = join(dir, 'AGENTS.md');
    writeFileSync(agentsPath, readFileSync(agentsPath, 'utf8').replaceAll('check:source', ''));
    assert.match(validateSourceInRepo(dir).join('\n'), /חסר חוק גיט ב-AGENTS\.md: check:source/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
