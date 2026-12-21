// Voice dictation splitting: the 21 prototype cases + integration helpers.
// Pure unit tests, no network, no Firebase, no emulator.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  splitVoiceText, shouldVerifyVoiceItems, qtyLabel,
  mergeVoiceItems, splitVoiceItem, removeVoiceItem, setVoiceQty,
} from '../voice-split.js';

const got = (input, options) =>
  splitVoiceText(input, options).items.map((it) => [it.text, it.qty, it.unclear]);

const CASES = [
  ['המשפט של אהוד', 'חלב גבינה לבנה ביצים שמן זית',
    [['חלב', 1, false], ['גבינה לבנה', 1, false], ['ביצים', 1, false], ['שמן זית', 1, false]]],
  ['עם פסיקים', 'חלב, גבינה לבנה, שמפו',
    [['חלב', 1, false], ['גבינה לבנה', 1, false], ['שמפו', 1, false]]],
  ['ניקיון', 'נייר טואלט אבקת כביסה סבון כלים',
    [['נייר טואלט', 1, false], ['אבקת כביסה', 1, false], ['סבון כלים', 1, false]]],
  ['חזה עוף ותפוחי אדמה', 'חזה עוף תפוחי אדמה מלפפון חמוץ',
    [['חזה עוף', 1, false], ['תפוחי אדמה', 1, false], ['מלפפון חמוץ', 1, false]]],
  ['כמות במילים', 'שני חלב שלוש ביצים',
    [['חלב', 2, false], ['ביצים', 3, false]]],
  ['כמות בספרות', '3 ביצים 2 לחם',
    [['ביצים', 3, false], ['לחם', 2, false]]],
  ['כמות אחרי מוצר', 'חלב 2 ביצים',
    [['חלב', 2, false], ['ביצים', 1, false]]],
  ['ו החיבור', 'חלב וביצים וגבינה צהובה',
    [['חלב', 1, false], ['ביצים', 1, false], ['גבינה צהובה', 1, false]]],
  ['לא מוכר באמצע', 'חלב טופו מעושן ביצים',
    [['חלב', 1, false], ['טופו מעושן', 1, true], ['ביצים', 1, false]]],
  ['לא מוכר בהתחלה', 'ממרח חרובים חלב',
    [['ממרח חרובים', 1, true], ['חלב', 1, false]]],
  ['הכול לא מוכר', 'משהו מיוחד לשבת',
    [['משהו מיוחד לשבת', 1, true]]],
  ['מוצר יחיד', 'גבינה לבנה', [['גבינה לבנה', 1, false]]],
  ['רשימה ארוכה', 'לחם מלא עגבניות מלפפונים בצל שום שמן זית מלח פלפל שחור',
    [['לחם מלא', 1, false], ['עגבניות', 1, false], ['מלפפונים', 1, false],
     ['בצל', 1, false], ['שום', 1, false], ['שמן זית', 1, false],
     ['מלח', 1, false], ['פלפל שחור', 1, false]]],
  ['יחידה צמודה', 'חלב ליטר קמח קילו',
    [['חלב ליטר', 1, false], ['קמח קילו', 1, false]]],
  ['קלט ריק', '   ', []],
  ['למידה — לפני תיקון', 'חלב ממרח חרובים ביצים',
    [['חלב', 1, false], ['ממרח חרובים', 1, true], ['ביצים', 1, false]]],
  ['למידה — אחרי תיקון', 'חלב ממרח חרובים ביצים',
    [['חלב', 1, false], ['ממרח חרובים', 1, false], ['ביצים', 1, false]],
    { learnedPhrases: ['ממרח חרובים'] }],
  ['למידה גוברת על מילון', 'חלב גבינה לבנה טבעונית ביצים',
    [['חלב', 1, false], ['גבינה לבנה טבעונית', 1, false], ['ביצים', 1, false]],
    { learnedPhrases: ['גבינה לבנה טבעונית'] }],
  ['כמות עם מוצר נלמד', 'שני ממרח חרובים חלב',
    [['ממרח חרובים', 2, false], ['חלב', 1, false]],
    { learnedPhrases: ['ממרח חרובים'] }],
  ['נקודה בסוף', 'חלב גבינה צהובה לחם.',
    [['חלב', 1, false], ['גבינה צהובה', 1, false], ['לחם', 1, false]]],
  ['שתייה וחטיפים', 'קולה מיץ תפוזים במבה שוקולד',
    [['קולה', 1, false], ['מיץ תפוזים', 1, false], ['במבה', 1, false], ['שוקולד', 1, false]]],
];

for (const [name, input, expected, options] of CASES) {
  test('פיצול: ' + name, () => assert.deepEqual(got(input, options), expected));
}

// --- Integration: when does the verification dialog appear? ---
test('אימות לא מופיע כשהכול מוכר', () => {
  const { items } = splitVoiceText('חלב גבינה לבנה ביצים שמן זית');
  assert.equal(shouldVerifyVoiceItems(items), false);
});
test('אימות מופיע כשיש פריט לא ברור', () => {
  const { items } = splitVoiceText('חלב טופו מעושן ביצים');
  assert.equal(shouldVerifyVoiceItems(items), true);
});
test('אימות מופיע בפיצול חריג של יותר מ־20 פריטים', () => {
  const many = Array.from({ length: 21 }, () => ({ text: 'חלב', qty: 1, unclear: false }));
  assert.equal(shouldVerifyVoiceItems(many), true);
  assert.equal(shouldVerifyVoiceItems(many.slice(0, 20)), false);
});
test('משפט עם פועל מסומן לא־ברור ולא מנוחש', () => {
  const { items } = splitVoiceText('תוסיף לי חלב');
  assert.equal(items[0].unclear, true);
  assert.equal(shouldVerifyVoiceItems(items), true);
});

// --- Integration: qty badge + verification actions ---
test('תג כמות רק כששונה מ־1', () => {
  assert.equal(qtyLabel(1), '');
  assert.equal(qtyLabel(undefined), '');
  assert.equal(qtyLabel(2), '×2');
  assert.equal(qtyLabel(0.5), '×0.5');
});
test('מיזוג, פיצול, מחיקה ושינוי כמות בצ׳יפים', () => {
  let items = splitVoiceText('חלב טופו מעושן ביצים').items;
  items = mergeVoiceItems(items, 0);
  assert.deepEqual(items.map((i) => i.text), ['חלב טופו מעושן', 'ביצים']);
  assert.equal(items[0].unclear, false);
  items = splitVoiceItem(items, 0);
  assert.deepEqual(items.map((i) => i.text), ['חלב', 'טופו', 'מעושן', 'ביצים']);
  items = removeVoiceItem(items, 1);
  assert.deepEqual(items.map((i) => i.text), ['חלב', 'מעושן', 'ביצים']);
  items = setVoiceQty(items, 0, 3);
  assert.equal(items[0].qty, 3);
  assert.equal(setVoiceQty(items, 0, 5000)[0].qty, 999);
  assert.equal(setVoiceQty(items, 0, 0)[0].qty, 0.5);
});
