import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataRoot = path.join(root, 'public', 'data', 'obshchestvovedenie');
const catalog = JSON.parse(await readFile(path.join(dataRoot, 'catalog.json'), 'utf8'));
const materialManifest = JSON.parse(await readFile(path.join(dataRoot, 'source-materials', 'user-materials.json'), 'utf8'));
assert.deepEqual(catalog.grades.map(({ grade }) => grade), [9, 10, 11], 'grade numbers must match their full grade directory names');
assert.deepEqual(catalog.grades.map(({ lessonCount }) => lessonCount), [22, 23, 23], 'lesson counts must match the three source grades');
for (const grade of catalog.grades) {
  for (const lesson of grade.lessons) assert.equal(lesson.grade, grade.grade, `${lesson.id} grade matches its catalog group`);
}
assert.equal(catalog.grades.reduce((n, g) => n + g.lessons.length, 0), 68, 'expected all 68 lessons');
assert.equal(catalog.sections.length, 12, 'expected 12 section review packs');
for (const section of catalog.sections) {
  const grade = catalog.grades.find(item => item.id === section.id.split('-section-')[0]);
  assert.ok(grade, `${section.id} references a known grade`);
  assert.equal(section.grade, grade.grade, `${section.id} grade matches its catalog group`);
}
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
const copied = materialManifest.items.filter(item => item.copiedToCurrentBranch);
for (const item of copied) {
  const localFile = path.join(dataRoot, 'assets', 'user-supplements', item.filename);
  await access(localFile);
}
console.log(`PASS: ${catalog.grades.length} grades, 68 lessons, ${lessonQuestions} lesson questions, 12 section reviews/${sectionQuestions} review questions, ${materialManifest.itemCount} user sources (${copied.length} bundled).`);
