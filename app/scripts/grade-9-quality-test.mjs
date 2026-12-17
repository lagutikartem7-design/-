import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const gradeRoot = path.join(root, 'content', 'obshchestvovedenie', 'grade-9');
const dataRoot = path.join(root, 'app', 'public', 'data', 'obshchestvovedenie');
const readJson = async (file) => JSON.parse(await readFile(file, 'utf8'));
const files = (await readdir(gradeRoot)).filter(name => /^\d{2}-.+\.md$/.test(name)).sort();
assert.equal(files.length, 22, 'grade 9 must contain all 22 lesson notes');

for (const file of files) {
  const content = await readFile(path.join(gradeRoot, file), 'utf8');
  const headings = content.split('\n').filter(line => /^##\s+/.test(line));
  const seen = new Set();
  for (const heading of headings) {
    assert.ok(!seen.has(heading), `${file} contains duplicate section heading: ${heading}`);
    seen.add(heading);
  }
  assert.ok(content.startsWith('# 9 класс · §'), `${file} has a grade/section heading`);
}

const citizenship = await readFile(path.join(gradeRoot, '13-person-and-state.md'), 'utf8');
assert.match(citizenship, /семи лет/i, 'textbook edition must retain its seven-year historical wording');
assert.match(citizenship, /историческ/i, 'legacy seven-year citizenship condition must be explicitly identified as historical');
assert.match(citizenship, /издании 2020 года/i, 'citizenship source edition must be dated correctly');
assert.match(citizenship, /пяти лет/i, 'current five-year citizenship condition must be stated');
assert.match(citizenship, /действующ/i, 'current citizenship condition must be distinguished from the historical textbook wording');
assert.match(citizenship, /девяноста суток|90 суток/i, 'current continuous-residence explanation must state the annual absence allowance');
const constitution = await readFile(path.join(gradeRoot, '14-constitution.md'), 'utf8');
assert.match(constitution, /146 статей[\s\S]{0,180}(?:2019|учебник)/i, '146-article structure must be dated to the textbook edition');
const government = await readFile(path.join(gradeRoot, '16-government-power.md'), 'utf8');
assert.match(government, /Всебелорусское народное собрание[\s\S]{0,500}высший представительный орган народовластия/i, 'current constitutional status of the All-Belarusian People\'s Assembly must be explained');
assert.match(government, /глава 3¹|глава 31/i, 'VNS chapter must be identified');
const minors = await readFile(path.join(gradeRoot, '17-minors-rights.md'), 'utf8');
assert.match(minors, /обязанности ребёнка[\s\S]{0,700}овладевать знаниями/i, 'child duties must include education and preparation for work');

// Guard against known high-impact content/key regressions discovered in the second audit pass.
const communicationQuiz = await readJson(path.join(gradeRoot, '07-communication-quiz.json'));
const virtualCommunication = communicationQuiz.questions.find(q => q.id === 'q9');
assert.ok(virtualCommunication.correctOptionIds.includes('d'), 'virtual-communication quiz must key personal-information protection as correct');
const familyQuiz = await readJson(path.join(gradeRoot, '09-family-relations-quiz.json'));
const familyStats = familyQuiz.questions.find(q => q.id === 'q10');
assert.ok(familyStats.options.some(o => o.id === 'b' && /4,7 %/.test(o.text)), 'family statistics must retain 4.7% for fear of loneliness');
assert.ok(familyStats.options.some(o => o.id === 'd' && /5,4 %/.test(o.text)), 'family statistics must retain 5.4% for independence from parents');
const minorsQuiz = await readJson(path.join(gradeRoot, '17-minors-rights-quiz.json'));
const duties = minorsQuiz.questions.find(q => q.id === 'q11');
assert.equal(duties.correctOptionIds.length, 5, 'child duties question must key all five listed duties');
assert.ok(duties.options.some(o => duties.correctOptionIds.includes(o.id) && /овладевать знаниями/i.test(o.text)), 'child duties key must include education and preparation for work');
const selfKnowledgeQuiz = await readJson(path.join(gradeRoot, '05-self-knowledge-quiz.json'));
assert.match(selfKnowledgeQuiz.questions.find(q => q.id === 'q10').explanation, /не означает причинение себе физического или психологического вреда/i, 'self-punishment wording must be safely contextualized');

// Validate every question, answer key, option ID, and explanation in all grade-9 lesson tests.
const lessonQuizFiles = (await readdir(gradeRoot)).filter(name => /^\d{2}-.+-quiz\.json$/.test(name)).sort();
const lessonPrompts = new Set();
assert.equal(lessonQuizFiles.length, 22, 'every lesson must have its own quiz');
const validateQuiz = (quiz, label) => {
  assert.ok(Array.isArray(quiz.questions) && quiz.questions.length > 0, `${label} has questions`);
  assert.equal(quiz.questionCount, quiz.questions.length, `${label} questionCount matches`);
  const questionIds = new Set();
  const answerPositions = [0, 0, 0, 0];
  for (const [index, q] of quiz.questions.entries()) {
    const where = `${label} question ${index + 1}`;
    assert.ok(q.id && !questionIds.has(q.id), `${where} has a unique ID`);
    questionIds.add(q.id);
    assert.ok(q.prompt?.trim(), `${where} has a prompt`);
    assert.ok(q.explanation?.trim(), `${where} has an explanation`);
    assert.ok(Array.isArray(q.options) && q.options.length >= 4, `${where} has at least four options`);
    const optionIds = q.options.map(o => o.id);
    assert.equal(new Set(optionIds).size, optionIds.length, `${where} has unique option IDs`);
    assert.ok(q.options.every(o => o.text?.trim()), `${where} has nonempty option text`);
    assert.ok(Array.isArray(q.correctOptionIds) && q.correctOptionIds.length > 0, `${where} has a key`);
    assert.ok(q.correctOptionIds.every(id => optionIds.includes(id)), `${where} key refers to existing options`);
    if (q.type === 'single') assert.equal(q.correctOptionIds.length, 1, `${where} single-answer key has exactly one answer`);
    else if (q.type === 'multiple') assert.ok(q.correctOptionIds.length >= 2, `${where} multiple-answer key has at least two answers`);
    else assert.fail(`${where} has unsupported question type ${q.type}`);
    if (q.correctOptionIds.length === 1) {
      const pos = optionIds.indexOf(q.correctOptionIds[0]);
      if (pos < 4) answerPositions[pos]++;
    }
  }
  const singleCount = quiz.questions.filter(q => q.correctOptionIds.length === 1).length;
  if (singleCount >= 4) {
    const used = answerPositions.filter(n => n > 0);
    assert.ok(used.length >= 4, `${label} distributes correct answers across A–D`);
    assert.ok(Math.max(...answerPositions) - Math.min(...answerPositions) <= 2, `${label} has no strong correct-position bias`);
  }
};

for (const file of lessonQuizFiles) {
  const quiz = await readJson(path.join(gradeRoot, file));
  validateQuiz(quiz, file);
  for (const q of quiz.questions) lessonPrompts.add(q.prompt.trim().toLocaleLowerCase('ru'));
}

// Final test must be comprehensive and must not repeat the section-review questions verbatim.
const reviewFiles = (await readdir(path.join(root, 'content', 'obshchestvovedenie', 'section-reviews', 'grade-9'))).filter(name => name.endsWith('-quiz.json'));
const reviewPrompts = new Set();
for (const file of reviewFiles) {
  const quiz = await readJson(path.join(root, 'content', 'obshchestvovedenie', 'section-reviews', 'grade-9', file));
  validateQuiz(quiz, file);
  for (const q of quiz.questions) reviewPrompts.add(q.prompt.trim().toLocaleLowerCase('ru'));
}
const finalTest = await readJson(path.join(root, 'content', 'obshchestvovedenie', 'section-reviews', 'final-tests', 'grade-9.json'));
assert.equal(finalTest.questions.length, 32, 'grade-9 final test has 32 questions');
assert.equal(finalTest.questionCount, 32, 'grade-9 final test count metadata matches');
validateQuiz(finalTest, 'grade-9 final test');
assert.ok(finalTest.questions.every(q => !reviewPrompts.has(q.prompt.trim().toLocaleLowerCase('ru'))), 'final test must not duplicate section-review prompts verbatim');
assert.ok(finalTest.questions.every(q => !lessonPrompts.has(q.prompt.trim().toLocaleLowerCase('ru'))), 'final test must use fresh prompts, not repeat lesson-bank prompts verbatim');
assert.equal(new Set(finalTest.questions.map(q => q.prompt.trim().toLocaleLowerCase('ru'))).size, 32, 'final test prompts are unique');
const coverage = finalTest.questions.reduce((acc, q) => {
  const lesson = Number(q.sourceLesson?.slice(0, 2));
  assert.ok(lesson >= 1 && lesson <= 22, `final question ${q.id} traces to a lesson`);
  const section = lesson <= 5 ? 1 : lesson <= 11 ? 2 : lesson <= 17 ? 3 : 4;
  acc[section]++;
  return acc;
}, [0, 0, 0, 0, 0]);
assert.deepEqual(coverage.slice(1), [8, 8, 8, 8], 'final test covers each of the four textbook sections with eight questions');
assert.equal(new Set(finalTest.questions.map(q => q.sourceLesson)).size, 22, 'final test draws from all 22 lesson banks');

// Ensure the edited source material was actually synchronized into the app's public data.
const catalog = await readJson(path.join(dataRoot, 'catalog.json'));
const grade = catalog.grades.find(g => g.grade === 9 || g.id === 'grade-9');
assert.ok(grade, 'grade 9 exists in app catalog');
for (const lesson of grade.lessons) {
  const sourceNote = await readFile(path.join(root, 'content', 'obshchestvovedenie', lesson.file), 'utf8');
  const bundledNote = await readFile(path.join(dataRoot, lesson.file), 'utf8');
  assert.equal(bundledNote, sourceNote, `${lesson.id} note is synchronized`);
  const sourceQuiz = await readFile(path.join(root, 'content', 'obshchestvovedenie', lesson.quizFile), 'utf8');
  const bundledQuiz = await readFile(path.join(dataRoot, lesson.quizFile), 'utf8');
  assert.equal(bundledQuiz, sourceQuiz, `${lesson.id} quiz is synchronized`);
}
console.log(`PASS: ${files.length} notes, ${lessonQuizFiles.length} lesson tests, all question keys/options, critical multi-select/statistics safeguards, current legal markers, 32-question final test (8 per section, all 22 lessons, no verbatim lesson/review duplicates), and app synchronization.`);
