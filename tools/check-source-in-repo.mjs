import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const requiredFiles = [
  'app/package.json',
  'app/package-lock.json',
  'app/index.html',
  'app/vite.config.ts',
  'app/tsconfig.json',
  'app/src/main.tsx',
  'app/src/App.tsx',
  'app/scripts/prepare-assets.mjs',
];

const requiredDirectories = [
  'app/src/features',
  'app/src/shared',
  'app/public',
  'app/assets',
];

const externalSourceMarkers = [
  'shopping-list-react-ui-prototype',
  'קוד ה־React מחוץ למאגר',
  'קוד React מחוץ למאגר',
  'קוד ה־React אינו במאגר',
  'קוד React אינו במאגר',
];

function readJson(path, errors) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    errors.push(`קובץ JSON חסר או לא תקין: ${path}`);
    return {};
  }
}

function countFiles(dir, predicate) {
  if (!existsSync(dir)) return 0;
  let count = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) count += countFiles(path, predicate);
    else if (predicate(path)) count += 1;
  }
  return count;
}

export function validateSourceInRepo(root = process.cwd()) {
  const errors = [];

  for (const relativePath of requiredFiles) {
    const path = join(root, relativePath);
    if (!existsSync(path) || !statSync(path).isFile() || statSync(path).size === 0) {
      errors.push(`חסר קובץ מקור חי במאגר: ${relativePath}`);
    }
  }

  for (const relativePath of requiredDirectories) {
    const path = join(root, relativePath);
    if (!existsSync(path) || !statSync(path).isDirectory() || readdirSync(path).length === 0) {
      errors.push(`חסרה תיקיית מקור חי במאגר: ${relativePath}/`);
    }
  }

  const featureTests = countFiles(join(root, 'app/src/features'), (path) => /\.test\.(ts|tsx)$/.test(path));
  if (featureTests === 0) errors.push('אין טסטי React בתוך app/src/features');

  const rootPackage = readJson(join(root, 'package.json'), errors);
  const appPackage = readJson(join(root, 'app/package.json'), errors);
  const rootScripts = rootPackage.scripts ?? {};
  const appScripts = appPackage.scripts ?? {};

  for (const script of ['build', 'dev', 'test', 'lint', 'audit', 'size']) {
    if (!rootScripts[script]?.includes('app')) {
      errors.push(`סקריפט השורש ${script} חייב להפנות ל-app/`);
    }
  }
  if (!rootScripts.test?.includes('tests/source-in-repo.test.mjs')) {
    errors.push('npm test חייב להריץ את בדיקת מקור האפליקציה במאגר');
  }
  if (rootScripts['check:source'] !== 'node tools/check-source-in-repo.mjs') {
    errors.push('חסר סקריפט check:source לבדיקת מקור האפליקציה במאגר');
  }
  for (const script of ['build', 'dev', 'test', 'typecheck']) {
    if (!appScripts[script]) errors.push(`חסר סקריפט ${script} ב-app/package.json`);
  }
  if (!appPackage.dependencies?.react || !appPackage.dependencies?.['react-dom']) {
    errors.push('app/package.json חייב לכלול react ו-react-dom');
  }

  const checkedTextFiles = [
    'package.json',
    'app/package.json',
    'AGENTS.md',
    'README.md',
    'docs/tasks-he.md',
    'docs/decisions-he.md',
    'docs/deploy-rollback-he.md',
    'docs/features-he.md',
  ];
  for (const relativePath of checkedTextFiles) {
    const path = join(root, relativePath);
    if (!existsSync(path)) {
      errors.push(`חסר מסמך חוקי גיט: ${relativePath}`);
      continue;
    }
    const text = readFileSync(path, 'utf8');
    for (const marker of externalSourceMarkers) {
      if (text.includes(marker)) errors.push(`${relativePath} מפנה למקור חי מחוץ למאגר: ${marker}`);
    }
  }

  const agents = existsSync(join(root, 'AGENTS.md')) ? readFileSync(join(root, 'AGENTS.md'), 'utf8') : '';
  for (const requiredRule of [
    'כל הקוד והמסמכים נשמרים בגיט',
    'app/',
    'אין קוד חי',
    'מיזוג ל־`main`',
    'פרסום מהקומיט הממוזג',
    'באישורו המפורש של אהוד',
    'check:source',
  ]) {
    if (!agents.includes(requiredRule)) errors.push(`חסר חוק גיט ב-AGENTS.md: ${requiredRule}`);
  }

  const deploy = existsSync(join(root, 'docs/deploy-rollback-he.md'))
    ? readFileSync(join(root, 'docs/deploy-rollback-he.md'), 'utf8')
    : '';
  for (const requiredRule of ['app/', 'main', 'קומיט', 'אישורו המפורש']) {
    if (!deploy.includes(requiredRule)) errors.push(`חסר חוק פרסום מהמאגר ב-docs/deploy-rollback-he.md: ${requiredRule}`);
  }

  return errors;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const errors = validateSourceInRepo();
  if (errors.length > 0) {
    console.error('בדיקת מקור האפליקציה במאגר נכשלה:');
    for (const error of errors) console.error(`- ${error}`);
    process.exit(1);
  }
  console.log('מקור האפליקציה נמצא ב-app/ במאגר, והסקריפטים והחוקים מפנים אליו.');
}
