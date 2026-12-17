import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const root = path.join(projectRoot, 'content/obshchestvovedenie');
const grades = [10, 11];
let lessonCount = 0;
let questionCount = 0;
const errors = [];

for (const grade of grades) {
  const dir = path.join(root, `grade-${grade}`);
  const files = fs.readdirSync(dir).filter((name) => name.endsWith('-quiz.json')).sort();
  if (files.length !== 23) errors.push(`Grade ${grade}: expected 23 lesson quizzes, found ${files.length}`);
  for (const file of files) {
    const full = path.join(dir, file);
    const quiz = JSON.parse(fs.readFileSync(full, 'utf8'));
    if (quiz.grade !== grade) errors.push(`${file}: incorrect grade metadata`);
    if (!Array.isArray(quiz.questions) || quiz.questionCount !== quiz.questions.length) errors.push(`${file}: questionCount mismatch`);
    if (!quiz.source?.textbook || !quiz.source?.printedPages) errors.push(`${file}: missing source metadata`);
    const ids = new Set();
    const prompts = new Set();
    for (const q of quiz.questions ?? []) {
      questionCount++;
      if (!q.id || ids.has(q.id)) errors.push(`${file}/${q.id}: missing or duplicate question id`);
      ids.add(q.id);
      if (!q.prompt?.trim() || !q.explanation?.trim()) errors.push(`${file}/${q.id}: empty prompt/explanation`);
      const normalized = q.prompt.toLocaleLowerCase('ru-RU').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
      if (prompts.has(normalized)) errors.push(`${file}/${q.id}: duplicate prompt in quiz`);
      prompts.add(normalized);
      if (!Array.isArray(q.options) || q.options.length < 4) errors.push(`${file}/${q.id}: fewer than four options`);
      const optionIds = (q.options ?? []).map((o) => o.id);
      if (new Set(optionIds).size !== optionIds.length) errors.push(`${file}/${q.id}: duplicate option id`);
      if ((q.options ?? []).some((o) => !o.text?.trim())) errors.push(`${file}/${q.id}: empty option`);
      const keys = q.correctOptionIds ?? [];
      if (!keys.length || keys.some((key) => !optionIds.includes(key)) || new Set(keys).size !== keys.length) errors.push(`${file}/${q.id}: invalid answer key`);
      if (q.type === 'single' && keys.length !== 1) errors.push(`${file}/${q.id}: single-answer task must have one key`);
      if (q.type !== 'single') errors.push(`${file}/${q.id}: unexpected task type ${q.type}`);
    }
    lessonCount++;
  }
}

// Content safeguard: Lasswell's fifth element is effect, not feedback.
{
  const note = fs.readFileSync(path.join(root, 'grade-10/04-social-communication.md'), 'utf8');
  const quiz = JSON.parse(fs.readFileSync(path.join(root, 'grade-10/04-social-communication-quiz.json'), 'utf8'));
  const q3 = quiz.questions.find((q) => q.id === 'q3');
  if (!note.includes('Эффект (результат воздействия сообщения)') || !note.includes('не является пятым элементом исходной формулы Лассуэлла')) errors.push('Grade 10 §4: Lasswell model must distinguish effect from feedback');
  if (!q3?.explanation?.includes('обратная связь не является названием этого элемента')) errors.push('Grade 10 §4/q3: explanation confuses Lasswell effect with feedback');
  const stateNote = fs.readFileSync(path.join(root, 'grade-10/07-state-political-system.md'), 'utf8');
  const stateQuiz = JSON.parse(fs.readFileSync(path.join(root, 'grade-10/07-state-political-system-quiz.json'), 'utf8'));
  const republicQ = stateQuiz.questions.find((q) => q.id === 'q7');
  if (!stateNote.includes('формируются выборным путём на определённый срок') || !republicQ?.explanation?.includes('не означает, что каждый высший орган обязательно избирается гражданами прямым голосованием')) errors.push('Grade 10 §7: republic definition must not imply direct popular election of every supreme body');
}

// Validate the composed final-test routes for grades 10 and 11 resolve all source packs and IDs.
for (const grade of grades) {
  const finalPath = path.join(root, `section-reviews/final-tests/grade-${grade}.json`);
  const finalTest = JSON.parse(fs.readFileSync(finalPath, 'utf8'));
  if (finalTest.grade !== grade || finalTest.questionCount !== 32 || finalTest.sources?.length !== 4) {
    errors.push(`Grade ${grade}: final-test metadata must declare four source packs and 32 questions`);
    continue;
  }
  let resolvedCount = 0;
  for (const source of finalTest.sources) {
    if (!Array.isArray(source.questionIds) || source.questionIds.length !== 8) {
      errors.push(`Grade ${grade}: ${source.section} must contribute eight questions`);
      continue;
    }
    const sourcePath = path.resolve(path.dirname(finalPath), source.quiz);
    if (!fs.existsSync(sourcePath)) {
      errors.push(`Grade ${grade}: missing final-test source ${source.quiz}`);
      continue;
    }
    const sourceQuiz = JSON.parse(fs.readFileSync(sourcePath, 'utf8'));
    const available = new Set((sourceQuiz.questions ?? []).map((q) => q.id));
    for (const questionId of source.questionIds) {
      if (!available.has(questionId)) errors.push(`Grade ${grade}: ${source.quiz} lacks question ${questionId}`);
      else resolvedCount++;
    }
  }
  if (resolvedCount !== finalTest.questionCount) errors.push(`Grade ${grade}: resolved ${resolvedCount} final questions, expected ${finalTest.questionCount}`);
}

if (errors.length) {
  console.error(errors.join('\n'));
  process.exitCode = 1;
} else {
  console.log(`PASS: grades 10–11, ${lessonCount} lesson quizzes/${questionCount} questions; metadata, IDs, options, keys, explanations, prompt uniqueness, and both 32-question final-test source maps validated.`);
}
