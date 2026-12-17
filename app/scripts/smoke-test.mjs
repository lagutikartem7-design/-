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
const offlineAssets = JSON.parse(await readFile(path.join(root, 'public', 'offline-assets.json'), 'utf8'));
assert.ok(offlineAssets.includes('/data/obshchestvovedenie/catalog.json'), 'offline manifest includes the generated course catalog');
assert.ok(offlineAssets.length >= 220, 'offline manifest covers synchronized lesson/review files and metadata');
for (const asset of offlineAssets) {
  assert.ok(asset.startsWith('/data/obshchestvovedenie/'), `${asset} stays within course data`);
  await access(path.join(root, 'public', asset.slice(1)));
}
function validateQuiz(quiz, context) {
  assert.ok(quiz && typeof quiz === 'object', `${context} is an object`);
  assert.ok(typeof quiz.id === 'string' && quiz.id.trim(), `${context} has an id`);
  assert.ok(typeof quiz.title === 'string' && quiz.title.trim(), `${context} has a title`);
  assert.ok(Array.isArray(quiz.questions) && quiz.questions.length > 0, `${context} has questions`);
  assert.equal(quiz.questionCount, quiz.questions.length, `${context} question count matches`);
  assert.equal(new Set(quiz.questions.map(question => question.id)).size, quiz.questions.length, `${context} question ids are unique`);

  for (const [index, question] of quiz.questions.entries()) {
    const label = `${context} question ${index + 1}`;
    assert.ok(typeof question.id === 'string' && question.id.trim(), `${label} has an id`);
    assert.ok(['single', 'multiple'].includes(question.type), `${label} has a supported type`);
    assert.ok(typeof question.prompt === 'string' && question.prompt.trim(), `${label} has a prompt`);
    assert.ok(typeof question.explanation === 'string' && question.explanation.trim(), `${label} has an explanation`);
    assert.ok(Array.isArray(question.options) && question.options.length >= 2, `${label} has at least two options`);
    assert.ok(question.options.every(option => typeof option.id === 'string' && option.id.trim() && typeof option.text === 'string' && option.text.trim()), `${label} options have ids and text`);
    const optionIds = question.options.map(option => option.id);
    assert.equal(new Set(optionIds).size, optionIds.length, `${label} option ids are unique`);
    assert.ok(Array.isArray(question.correctOptionIds) && question.correctOptionIds.length > 0, `${label} has answer keys`);
    assert.equal(new Set(question.correctOptionIds).size, question.correctOptionIds.length, `${label} answer keys are unique`);
    assert.ok(question.correctOptionIds.every(id => optionIds.includes(id)), `${label} answer keys point to existing options`);
    if (question.type === 'single') assert.equal(question.correctOptionIds.length, 1, `${label} single-choice item has exactly one correct option`);
    if (question.type === 'multiple') assert.ok(question.correctOptionIds.length >= 2, `${label} multiple-choice item has multiple correct options`);
  }
}

let lessonQuestions = 0;
const quizIds = new Set();
for (const grade of catalog.grades) {
  for (const lesson of grade.lessons) {
    const note = await readFile(path.join(dataRoot, lesson.file), 'utf8');
    const quiz = JSON.parse(await readFile(path.join(dataRoot, lesson.quizFile), 'utf8'));
    assert.ok(note.startsWith('# '), `${lesson.id} has a lesson heading`);
    validateQuiz(quiz, lesson.id);
    assert.equal(quiz.grade, grade.grade, `${lesson.id} quiz grade matches catalog`);
    assert.equal(quiz.paragraph, lesson.paragraph, `${lesson.id} quiz paragraph matches catalog`);
    if (lesson.id === 'grade-9-13') {
      assert.equal(quiz.source?.legalUpdateEffectiveDate, '2021-06-18', 'grade 9 §13 legal update is dated');
      const citizenshipQuestion = quiz.questions.find(question => question.id === 'q10');
      assert.ok(citizenshipQuestion?.prompt.includes('статье 14'), 'grade 9 §13 q10 asks about the amended citizenship rule');
      const correctAnswer = citizenshipQuestion.options.find(option => citizenshipQuestion.correctOptionIds.includes(option.id));
      assert.match(correctAnswer?.text ?? '', /пять лет/i, 'grade 9 §13 q10 uses the updated five-year period');
    }
    assert.ok(!quizIds.has(quiz.id), `${lesson.id} quiz id is globally unique`);
    quizIds.add(quiz.id);
    lessonQuestions += quiz.questions.length;
  }
}
let sectionQuestions = 0;
for (const section of catalog.sections) {
  const note = await readFile(path.join(dataRoot, section.file), 'utf8');
  const quiz = JSON.parse(await readFile(path.join(dataRoot, section.quizFile), 'utf8'));
  assert.ok(note.startsWith('# '), `${section.id} has a heading`);
  validateQuiz(quiz, section.id);
  assert.equal(quiz.grade, section.grade, `${section.id} quiz grade matches catalog`);
  assert.equal(quiz.sectionTitle, section.title, `${section.id} quiz title matches catalog`);
  assert.ok(!quizIds.has(quiz.id), `${section.id} quiz id is globally unique`);
  quizIds.add(quiz.id);
  sectionQuestions += quiz.questions.length;
}
assert.equal(lessonQuestions, 618, 'expected 618 lesson questions');
assert.equal(sectionQuestions, 96, 'expected 96 section review questions');
const copied = materialManifest.items.filter(item => item.copiedToCurrentBranch);
for (const item of copied) {
  const localFile = path.join(dataRoot, 'assets', 'user-supplements', item.filename);
  await access(localFile);
}
console.log(`PASS: ${catalog.grades.length} grades, 68 lessons, ${lessonQuestions} lesson questions, 12 section reviews/${sectionQuestions} review questions, ${materialManifest.itemCount} user sources (${copied.length} bundled).`);
