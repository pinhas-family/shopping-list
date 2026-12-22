import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeItemName, nextQty, planDuplicateMerge, addResultMessage } from '../duplicate-merge.js';
import { splitVoiceText, planTypedAdd } from '../voice-split.js';

const open = (id, text, extra = {}) => ({ id, text, done: false, deleted: false, listId: 'main', due: '', cat: 'מוצרי חלב', ...extra });
const entry = (text, extra = {}) => ({ text, qty: 1, due: '', cat: 'מוצרי חלב', ...extra });

test('מיזוג: פריט קיים פתוח עולה כמות במקום שורה חדשה', () => {
  const plan = planDuplicateMerge([open('a', 'חלב')], [entry('חלב')], { listId: 'main' });
  assert.deepEqual(plan.creates, []);
  assert.deepEqual(plan.updates, [{ id: 'a', text: 'חלב', oldQty: 1, newQty: 2, addedQty: 1 }]);
  assert.equal(addResultMessage(plan), 'חלב עודכן לכמות 2');
});

test('מיזוג: כמות קיימת וכמות נוספת מצטברות', () => {
  const plan = planDuplicateMerge([open('a', 'חלב', { qty: 2 })], [entry('חלב', { qty: 3 })], { listId: 'main' });
  assert.equal(plan.updates[0].newQty, 5);
  assert.equal(addResultMessage(plan), 'חלב עודכן לכמות 5');
});

test('מיזוג בתוך אותה הוספה: חלב חלב = חלב ×2', () => {
  const { items } = splitVoiceText('חלב חלב');
  const plan = planDuplicateMerge([], items.map(i => entry(i.text, { qty: i.qty })), { listId: 'main' });
  assert.deepEqual(plan.creates, [entry('חלב', { qty: 2 })]);
  assert.deepEqual(plan.updates, []);
});

test('מיזוג בתוך אותה הוספה עם כמויות: שני חלב חלב = חלב ×3', () => {
  const plan = planDuplicateMerge([], [entry('חלב', { qty: 2 }), entry('חלב')], { listId: 'main' });
  assert.deepEqual(plan.creates, [entry('חלב', { qty: 3 })]);
});

test('הקלדה ודיבור: גבינה לבנה כפולה מתמזגת', () => {
  const typed = planTypedAdd('גבינה לבנה גבינה לבנה').items;
  const plan = planDuplicateMerge([open('g', 'גבינה לבנה')], typed.map(i => entry(i.text, { qty: i.qty })), { listId: 'main' });
  assert.deepEqual(plan.creates, []);
  assert.equal(plan.updates[0].newQty, 3);
});

test('נרמול שם: רווחים, ניקוד, אותיות סופיות ופיסוק', () => {
  assert.equal(normalizeItemName('  חָלָב  '), normalizeItemName('חלב'));
  assert.equal(normalizeItemName('מלפפון'), normalizeItemName('מלפפונ'));
  assert.equal(normalizeItemName('גבינה   לבנה.'), normalizeItemName('גבינה לבנה'));
  const plan = planDuplicateMerge([open('a', 'חלב')], [entry(' חָלָב ')], { listId: 'main' });
  assert.equal(plan.updates.length, 1);
});

test('לא ממזג: פריט נקנה, מחוק, רשימה אחרת או סוג אחר', () => {
  const existing = [
    open('done', 'חלב', { done: true }),
    open('gone', 'חלב', { deleted: true }),
    open('other', 'חלב', { listId: 'trip' }),
    open('list', 'חלב', { kind: 'list' }),
  ];
  const plan = planDuplicateMerge(existing, [entry('חלב')], { listId: 'main' });
  assert.equal(plan.creates.length, 1);
  assert.deepEqual(plan.updates, []);
});

test('לא ממזג בשקט: תאריך יעד או קטגוריה שונים נשארים שורה נפרדת', () => {
  const byDue = planDuplicateMerge([open('a', 'חלב', { due: '2026-12-25' })], [entry('חלב')], { listId: 'main' });
  assert.equal(byDue.creates.length, 1);
  const byCat = planDuplicateMerge([open('a', 'חלב')], [entry('חלב', { cat: 'אחר' })], { listId: 'main' });
  assert.equal(byCat.creates.length, 1);
  const same = planDuplicateMerge(
    [open('a', 'חלב', { due: '2026-12-25' })],
    [entry('חלב', { due: '2026-12-25' })], { listId: 'main' });
  assert.equal(same.updates.length, 1);
});

test('כפילויות קיימות לא נמחקות: ממזגים רק לשורה הראשונה', () => {
  const plan = planDuplicateMerge([open('a', 'חלב'), open('b', 'חלב')], [entry('חלב')], { listId: 'main' });
  assert.deepEqual(plan.updates.map(u => u.id), ['a']);
  assert.deepEqual(plan.creates, []);
});

test('הודעות: מיזוג מרובה ומיזוג עם יצירה, בלי ביטול', () => {
  const multi = planDuplicateMerge(
    [open('a', 'חלב'), open('b', 'ביצים')],
    [entry('חלב'), entry('ביצים')], { listId: 'main' });
  assert.equal(addResultMessage(multi), '2 פריטים עודכנו בכמות');
  const mixed = planDuplicateMerge(
    [open('a', 'חלב')],
    [entry('חלב'), entry('לחם', { cat: 'לחם ומאפים' })], { listId: 'main' });
  assert.equal(addResultMessage(mixed), 'נוספו 1 פריטים, 1 עודכנו בכמות');
  const plain = planDuplicateMerge([], [entry('חלב')], { listId: 'main' });
  assert.equal(addResultMessage(plain), null);
});

test('כפתורי כמות: צעד 1, לא יורדים מתחת ל־1', () => {
  assert.equal(nextQty(1, 1), 2);
  assert.equal(nextQty(2, -1), 1);
  assert.equal(nextQty(1, -1), 1);
  assert.equal(nextQty(0.5, -1), 1);
  assert.equal(nextQty(1.5, -1), 1);
  assert.equal(nextQty(undefined, 1), 2);
});

test('index.html מחבר מיזוג, הודעה וכפתורי כמות בשורה', async () => {
  const { readFileSync } = await import('node:fs');
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /from "\.\/duplicate-merge\.js"/);
  assert.match(html, /planDuplicateMerge\(/);
  assert.match(html, /addResultMessage\(result\)/);
  assert.match(html, /className = "qtyctl"/);
  assert.match(html, /nextQty\(i\.qty, -1\)/);
  assert.match(html, /nextQty\(i\.qty, 1\)/);
  assert.match(html, /\.qtyctl button\{width:28px;height:32px/);
  // No undo button on the merge notice: addResultMessage is shown via plain toast.
  assert.doesNotMatch(html, /עודכן לכמות[^"]*", \(\) =>/);
});
