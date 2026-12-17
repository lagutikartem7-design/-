import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = path.resolve(appRoot, '..');
const sourceRoot = path.join(repoRoot, 'content', 'obshchestvovedenie');
const targetRoot = path.join(appRoot, 'public', 'data', 'obshchestvovedenie');

function gradeNumber(gradeId) {
  const match = /^grade-(\d+)$/.exec(gradeId);
  if (!match) throw new Error(`Invalid grade directory: ${gradeId}`);
  return Number(match[1]);
}

await mkdir(path.dirname(targetRoot), { recursive: true });
await rm(targetRoot, { recursive: true, force: true });
await cp(sourceRoot, targetRoot, { recursive: true });

const grades = [];
for (const grade of ['grade-9', 'grade-10', 'grade-11']) {
  const folder = path.join(sourceRoot, grade);
  const files = await readdir(folder);
  const lessons = [];
  for (const file of files.filter((name) => /^\d{2}-.+\.md$/.test(name) && !name.endsWith('-quiz.md')).sort()) {
    const raw = await readFile(path.join(folder, file), 'utf8');
    const paragraph = Number(file.slice(0, 2));
    const title = raw.match(/^#\s+(.+)$/m)?.[1]?.trim() ?? `§${paragraph}`;
    const idea = raw.match(/🎯\s*\*\*Идея параграфа:\*\*\s*(.+)/)?.[1]?.trim().replace(/\*+$/, '') ?? '';
    const pages = raw.match(/печатные страницы\s+(\d+[–-]\d+)/)?.[1] ?? '';
    const quizFile = file.replace(/\.md$/, '-quiz.json');
    const quizPath = path.join(folder, quizFile);
    let questionCount = 0;
    try { questionCount = JSON.parse(await readFile(quizPath, 'utf8')).questions?.length ?? 0; } catch {}
    lessons.push({
      id: `${grade}-${String(paragraph).padStart(2, '0')}`,
      grade: gradeNumber(grade), paragraph, title, idea, pages, questionCount,
      file: `/${grade}/${file}`,
      quizFile: `/${grade}/${quizFile}`,
    });
  }
  grades.push({ id: grade, grade: gradeNumber(grade), lessonCount: lessons.length, lessons });
}
const sections = [];
for (const grade of ['grade-9', 'grade-10', 'grade-11']) {
  const folder = path.join(sourceRoot, 'section-reviews', grade);
  const files = await readdir(folder);
  for (const file of files.filter((name) => /^section-\d{2}-.+\.md$/.test(name)).sort()) {
    const raw = await readFile(path.join(folder, file), 'utf8');
    const quizFile = `section-${file.slice(8, 10)}-quiz.json`;
    let quiz = {};
    try { quiz = JSON.parse(await readFile(path.join(folder, quizFile), 'utf8')); } catch {}
    const sectionNumber = Number(file.slice(8, 10));
    sections.push({
      id: `${grade}-section-${String(sectionNumber).padStart(2, '0')}`,
      grade: gradeNumber(grade), section: sectionNumber,
      title: quiz.sectionTitle || raw.match(/^#\s+(.+)$/m)?.[1]?.trim() || `Раздел ${sectionNumber}`,
      idea: raw.match(/🎯\s*\*\*Рамка раздела:\*\*\s*(.+)/)?.[1]?.trim() || '',
      pages: quiz.source?.printedPages || '',
      paragraphs: quiz.source?.section || '',
      questionCount: quiz.questions?.length || 0,
      file: `/section-reviews/${grade}/${file}`,
      quizFile: `/section-reviews/${grade}/${quizFile}`,
    });
  }
}
const catalog = {
  subject: 'Обществоведение',
  generatedAt: new Date().toISOString(),
  grades,
  sections,
  materialManifest: '/source-materials/user-materials.json',
  navigation: '/navigation.json',
};
await writeFile(path.join(targetRoot, 'catalog.json'), JSON.stringify(catalog, null, 2));
console.log(`Synced ${grades.reduce((sum, g) => sum + g.lessonCount, 0)} lessons and original content into public/data.`);

// Build a complete local offline manifest from the synchronized content tree.
async function collectFiles(dir, prefix = '') {
  const entries = await readdir(dir, { withFileTypes: true });
  const result = [];
  for (const entry of entries) {
    const relative = path.posix.join(prefix, entry.name);
    if (entry.isDirectory()) result.push(...await collectFiles(path.join(dir, entry.name), relative));
    else if (!entry.name.endsWith('.map')) result.push(`/data/obshchestvovedenie/${relative}`);
  }
  return result;
}
const offlineAssets = await collectFiles(targetRoot);
await writeFile(path.join(appRoot, 'public', 'offline-assets.json'), JSON.stringify(offlineAssets));
console.log(`Prepared ${offlineAssets.length} local files for offline caching.`);
