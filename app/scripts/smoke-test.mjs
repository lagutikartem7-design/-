import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataRoot = path.join(root, 'public', 'data', 'obshchestvovedenie');
const catalog = JSON.parse(await readFile(path.join(dataRoot, 'catalog.json'), 'utf8'));
assert.deepEqual(catalog.grades.map(({ grade }) => grade), [9, 10, 11], 'grade numbers must match full grade directory names');
for (const grade of catalog.grades) {
  for (const lesson of grade.lessons) assert.equal(lesson.grade, grade.grade, `${lesson.id} grade matches its catalog group`);
}
for (const section of catalog.sections) {
  const grade = catalog.grades.find(item => item.id === section.id.split('-section-')[0]);
  assert.ok(grade, `${section.id} references a known grade`);
  assert.equal(section.grade, grade.grade, `${section.id} grade matches its catalog group`);
}
const appSource = await readFile(path.join(root, 'src', 'App.tsx'), 'utf8');
assert.ok(appSource.includes('randomizedQuestions') && appSource.includes('Math.random()'), 'quiz option randomization is wired in the app');
assert.ok(appSource.includes('path="/final-test/:grade"'), 'final test route is registered');
const materialManifest = JSON.parse(await readFile(path.join(dataRoot, 'source-materials', 'user-materials.json'), 'utf8'));
const offlineAssets = JSON.parse(await readFile(path.join(root, 'public', 'offline-assets.json'), 'utf8'));
assert.ok(offlineAssets.length >= 200, 'offline manifest must include the complete local content set');
for (const url of offlineAssets) {
  assert.ok(url.startsWith('/data/obshchestvovedenie/'), `offline URL stays within local content: ${url}`);
  await access(path.join(root, 'public', url.slice(1)));
}
const serviceWorker = await readFile(path.join(root, 'public', 'sw.js'), 'utf8');
assert.ok(serviceWorker.includes('DATA_CACHE') && serviceWorker.includes('offline-assets.json'), 'service worker caches the offline content manifest');
assert.equal(catalog.grades.reduce((n, g) => n + g.lessons.length, 0), 68, 'expected all 68 lessons');
assert.equal(catalog.sections.length, 12, 'expected 12 section review packs');
assert.equal(materialManifest.itemCount, 109, 'expected full 109 item source manifest');
let lessonQuestions = 0;
for (const grade of catalog.grades) {
  for (const lesson of grade.lessons) {
    const note = await readFile(path.join(dataRoot, lesson.file), 'utf8');
    const quiz = JSON.parse(await readFile(path.join(dataRoot, lesson.quizFile), 'utf8'));
    assert.ok(note.startsWith('# '), `${lesson.id} has a lesson heading`);
    assert.ok(Array.isArray(quiz.questions) && quiz.questions.length > 0, `${lesson.id} has questions`);
    assert.equal(quiz.questionCount, quiz.questions.length, `${lesson.id} question count matches`);
    for (const [index, question] of quiz.questions.entries()) {
      assert.ok(question.prompt && question.explanation, `${lesson.id} question ${index + 1} has prompt/explanation`);
      assert.ok(question.correctOptionIds?.length, `${lesson.id} question ${index + 1} has an answer key`);
      assert.ok(question.correctOptionIds.every(id => question.options.some(option => option.id === id)), `${lesson.id} question ${index + 1} key points to an option`);
    }
    lessonQuestions += quiz.questions.length;
  }
}
let sectionQuestions = 0;
for (const section of catalog.sections) {
  const note = await readFile(path.join(dataRoot, section.file), 'utf8');
  const quiz = JSON.parse(await readFile(path.join(dataRoot, section.quizFile), 'utf8'));
  assert.ok(note.startsWith('# '), `${section.id} has a heading`);
  assert.ok(quiz.questions?.length, `${section.id} has trainer questions`);
  sectionQuestions += quiz.questions.length;
}
const finalDir = path.join(dataRoot, 'section-reviews', 'final-tests');
const finalTest = JSON.parse(await readFile(path.join(finalDir, 'grade-9.json'), 'utf8'));
assert.equal(finalTest.questions?.length, 32, 'grade 9 final test must contain 32 questions');
assert.equal(finalTest.questionCount, 32, 'grade 9 final test count metadata matches');
for (const grade of [9, 10, 11]) {
  const metadata = JSON.parse(await readFile(path.join(finalDir, `grade-${grade}.json`), 'utf8'));
  if (grade === 9) {
    assert.equal(metadata.questions.length, 32, 'grade 9 final test has authored questions');
  } else {
    assert.equal(metadata.questionCount, 32, `grade ${grade} final test metadata count`);
    assert.equal(metadata.sources?.length, 4, `grade ${grade} final test has four section sources`);
    let composed = 0;
    for (const source of metadata.sources) {
      const sectionPath = path.resolve(finalDir, source.quiz);
      assert.ok(sectionPath.startsWith(path.join(dataRoot, 'section-reviews', `grade-${grade}`)), `grade ${grade} final source stays inside its section folder`);
      const sectionQuiz = JSON.parse(await readFile(sectionPath, 'utf8'));
      for (const id of source.questionIds ?? []) {
        assert.ok(sectionQuiz.questions.some(q => q.id === id), `grade ${grade} final source question ${id} exists`);
        composed++;
      }
    }
    assert.equal(composed, 32, `grade ${grade} final test composes exactly 32 questions`);
  }
}
for (const grade of [9, 10, 11]) {
  const metadata = JSON.parse(await readFile(path.join(finalDir, `grade-${grade}.json`), 'utf8'));
  const questions = metadata.questions ?? [];
  for (const [index, question] of questions.entries()) {
    assert.ok(question.prompt && question.explanation, `grade ${grade} final question ${index + 1} has prompt/explanation`);
    assert.ok(question.correctOptionIds?.length, `grade ${grade} final question ${index + 1} has an answer key`);
    assert.ok(question.correctOptionIds.every(id => question.options.some(option => option.id === id)), `grade ${grade} final question ${index + 1} key points to an option`);
  }
}
assert.ok(appSource.includes('meta.sources.map') && appSource.includes('final question count'), 'grades 10–11 composed final tests are assembled from section quiz sources');
assert.ok(appSource.includes('final-test-links') && appSource.includes('/final-test/${g}'), 'final-test entry points exist for all grades');
const copied = materialManifest.items.filter(item => item.copiedToCurrentBranch);
for (const item of copied) {
  const localFile = path.join(dataRoot, 'assets', 'user-supplements', item.filename);
  await access(localFile);
}
console.log(`PASS: ${catalog.grades.length} grades, 68 lessons, ${lessonQuestions} lesson questions, 12 section reviews/${sectionQuestions} review questions, ${finalTest.questions.length} final grade-9 questions, ${materialManifest.itemCount} user sources (${copied.length} bundled).`);
