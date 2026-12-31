// Pure write-logic tests, adapted from the live app's
// tests/voice-split.test.mjs and tests/duplicate-merge.test.mjs.
// No network, no Firebase, no family data.
import { describe, it, expect } from 'vitest'
import {
  splitVoiceText, splitTypedText, planTypedAdd, shouldVerifyVoiceItems, qtyLabel,
  mergeVoiceItems, splitVoiceItem, removeVoiceItem, setVoiceQty,
  sanitizeLearnedPhrases, learningDelta, mergeLearnedPhrases, MAX_LEARNED_PHRASES,
  type VoiceItem,
} from './voice-split'
import {
  normalizeItemName, nextQty, planDuplicateMerge, addResultMessage,
  type ExistingItem, type MergeEntry,
} from './duplicate-merge'
import { guessCat, itemCategory } from '../../shared/model'

const got = (input: string, options?: { learnedPhrases: string[] }) =>
  splitVoiceText(input, options).items.map((it) => [it.text, it.qty, it.unclear])

const CASES: [string, string, [string, number, boolean][], { learnedPhrases: string[] }?][] = [
  ['המשפט של אהוד', 'חלב גבינה לבנה ביצים שמן זית',
    [['חלב', 1, false], ['גבינה לבנה', 1, false], ['ביצים', 1, false], ['שמן זית', 1, false]]],
  ['עם פסיקים', 'חלב, גבינה לבנה, שמפו',
    [['חלב', 1, false], ['גבינה לבנה', 1, false], ['שמפו', 1, false]]],
  ['ניקיון', 'נייר טואלט אבקת כביסה סבון כלים',
    [['נייר טואלט', 1, false], ['אבקת כביסה', 1, false], ['סבון כלים', 1, false]]],
  ['חזה עוף ותפוחי אדמה', 'חזה עוף תפוחי אדמה מלפפון חמוץ',
    [['חזה עוף', 1, false], ['תפוחי אדמה', 1, false], ['מלפפון חמוץ', 1, false]]],
  ['כמות במילים', 'שני חלב שלוש ביצים', [['חלב', 2, false], ['ביצים', 3, false]]],
  ['כמות בספרות', '3 ביצים 2 לחם', [['ביצים', 3, false], ['לחם', 2, false]]],
  ['כמות אחרי מוצר', 'חלב 2 ביצים', [['חלב', 2, false], ['ביצים', 1, false]]],
  ['ו החיבור', 'חלב וביצים וגבינה צהובה',
    [['חלב', 1, false], ['ביצים', 1, false], ['גבינה צהובה', 1, false]]],
  ['לא מוכר באמצע', 'חלב טופו מעושן ביצים',
    [['חלב', 1, false], ['טופו מעושן', 1, true], ['ביצים', 1, false]]],
  ['לא מוכר בהתחלה', 'ממרח חרובים חלב',
    [['ממרח חרובים', 1, true], ['חלב', 1, false]]],
  ['הכול לא מוכר', 'משהו מיוחד לשבת', [['משהו מיוחד לשבת', 1, true]]],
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
]

describe('פיצול דיבור בלי פסיקים', () => {
  for (const [name, input, expected, options] of CASES) {
    it('פיצול: ' + name, () => expect(got(input, options)).toEqual(expected))
  }
  it('אימות לא מופיע כשהכול מוכר', () => {
    expect(shouldVerifyVoiceItems(splitVoiceText('חלב גבינה לבנה ביצים שמן זית').items)).toBe(false)
  })
  it('אימות מופיע כשיש פריט לא ברור', () => {
    expect(shouldVerifyVoiceItems(splitVoiceText('חלב טופו מעושן ביצים').items)).toBe(true)
  })
  it('אימות מופיע בפיצול חריג של יותר מ־20 פריטים', () => {
    const many: VoiceItem[] = Array.from({ length: 21 },
      () => ({ text: 'חלב', qty: 1, unclear: false, source: 'dictionary' }))
    expect(shouldVerifyVoiceItems(many)).toBe(true)
    expect(shouldVerifyVoiceItems(many.slice(0, 20))).toBe(false)
  })
  it('משפט עם פועל מסומן לא־ברור ולא מנוחש', () => {
    const { items } = splitVoiceText('תוסיף לי חלב')
    expect(items[0].unclear).toBe(true)
    expect(shouldVerifyVoiceItems(items)).toBe(true)
  })
  it('תג כמות רק כששונה מ־1', () => {
    expect(qtyLabel(1)).toBe('')
    expect(qtyLabel(undefined)).toBe('')
    expect(qtyLabel(2)).toBe('×2')
    expect(qtyLabel(0.5)).toBe('×0.5')
  })
  it('מיזוג, פיצול, מחיקה ושינוי כמות בצ׳יפים', () => {
    let items = splitVoiceText('חלב טופו מעושן ביצים').items
    items = mergeVoiceItems(items, 0)
    expect(items.map((i) => i.text)).toEqual(['חלב טופו מעושן', 'ביצים'])
    expect(items[0].unclear).toBe(false)
    items = splitVoiceItem(items, 0)
    expect(items.map((i) => i.text)).toEqual(['חלב', 'טופו', 'מעושן', 'ביצים'])
    items = removeVoiceItem(items, 1)
    expect(items.map((i) => i.text)).toEqual(['חלב', 'מעושן', 'ביצים'])
    items = setVoiceQty(items, 0, 3)
    expect(items[0].qty).toBe(3)
    expect(setVoiceQty(items, 0, 5000)[0].qty).toBe(999)
    expect(setVoiceQty(items, 0, 0)[0].qty).toBe(0.5)
  })
})

describe('הקלדה עם אותו פיצול חכם', () => {
  const typed = (input: string, options?: { learnedPhrases: string[] }) =>
    splitTypedText(input, options).items.map((it) => [it.text, it.qty, it.unclear])
  it('הקלדה בלי פסיקים מתפצלת חכם בלי אימות', () => {
    expect(typed('חלב גבינה לבנה ביצים שמן זית')).toEqual(
      [['חלב', 1, false], ['גבינה לבנה', 1, false], ['ביצים', 1, false], ['שמן זית', 1, false]])
    expect(planTypedAdd('חלב גבינה לבנה ביצים שמן זית').verify).toBe(false)
  })
  it('הקלדה עם פסיקים ממשיכה לעבוד כמו היום', () => {
    expect(typed('חלב, גבינה לבנה, שמפו')).toEqual(
      [['חלב', 1, false], ['גבינה לבנה', 1, false], ['שמפו', 1, false]])
    expect(typed('מתנה לאמא, כרטיס ברכה')).toEqual(
      [['מתנה לאמא', 1, false], ['כרטיס ברכה', 1, false]])
    expect(planTypedAdd('מתנה לאמא, כרטיס ברכה').verify).toBe(false)
  })
  it('הקלדה לא ברורה בלי פסיקים דורשת אימות', () => {
    expect(typed('חלב טופו מעושן ביצים')).toEqual(
      [['חלב', 1, false], ['טופו מעושן', 1, true], ['ביצים', 1, false]])
    expect(planTypedAdd('חלב טופו מעושן ביצים').verify).toBe(true)
    expect(planTypedAdd('חלב טופו מעושן, ביצים').verify).toBe(true)
  })
  it('הקלדה עם כמות במילים ובספרות', () => {
    expect(typed('שני חלב שלוש ביצים')).toEqual([['חלב', 2, false], ['ביצים', 3, false]])
    expect(typed('2 חלב, 3 ביצים')).toEqual([['חלב', 2, false], ['ביצים', 3, false]])
    expect(typed('חלב 1.5 ליטר ביצים')).toEqual([['חלב ליטר', 1.5, false], ['ביצים', 1, false]])
  })
  it('תאריך יעד וקטגוריה ידנית נשמרים בתוכנית ההוספה', () => {
    const plan = planTypedAdd('חלב טופו מעושן', { due: '2026-12-25', manualCat: 'מוצרי חלב' })
    expect(plan.verify).toBe(true)
    expect(plan.due).toBe('2026-12-25')
    expect(plan.manualCat).toBe('מוצרי חלב')
    const plain = planTypedAdd('חלב ביצים')
    expect(plain.due).toBe('')
    expect(plain.manualCat).toBeNull()
  })
  it('הדבקה מרובת שורות אחרי המרה לפסיקים לא נשברת', () => {
    expect(typed('חלב, גבינה לבנה, טופו מעושן')).toEqual(
      [['חלב', 1, false], ['גבינה לבנה', 1, false], ['טופו מעושן', 1, false]])
  })
})

describe('למידה בענן לכל משק בית', () => {
  it('ניקוי ביטויים ומגבלות', () => {
    expect(sanitizeLearnedPhrases(
      ['ממרח חרובים', 'ממרח חרובים', '', 'א ב ג ד ה', 'x'.repeat(61), 42, null],
    )).toEqual(['ממרח חרובים'])
    const many = Array.from({ length: 600 }, (_, i) => 'מוצר' + i)
    expect(sanitizeLearnedPhrases(many).length).toBe(MAX_LEARNED_PHRASES)
  })
  it('אישור לא־ברור נלמד, פיצול נלמד נשכח', () => {
    const initial = splitVoiceText('חלב ממרח חרובים ביצים').items
    expect(learningDelta(initial, initial, [])).toEqual({ add: ['ממרח חרובים'], remove: [] })
    const learned = ['ממרח חרובים']
    const before = splitVoiceText('חלב ממרח חרובים ביצים', { learnedPhrases: learned }).items
    const split = splitVoiceItem(before, 1)
    expect(learningDelta(before, split, learned)).toEqual({ add: [], remove: ['ממרח חרובים'] })
  })
  it('מיזוג משתמש נלמד ומיזוג מערך עם תקרה', () => {
    const initial = splitVoiceText('קינואה אדומה חלב').items
    const merged = mergeVoiceItems(initial, 0)
    expect(learningDelta(initial, merged, []).add).toContain('קינואה אדומה')
    expect(mergeLearnedPhrases(['ישן', 'למחיקה'], { add: ['חדש', 'ישן'], remove: ['למחיקה'] }))
      .toEqual(['ישן', 'חדש'])
    const full = Array.from({ length: 500 }, (_, i) => 'מוצר' + i)
    expect(mergeLearnedPhrases(full, { add: ['עוד אחד'], remove: [] }).length).toBe(500)
  })
  it('ביטוי נלמד מהענן מפצל נכון בדיבור ובהקלדה', () => {
    const learnedPhrases = ['ממרח חרובים']
    expect(got('חלב ממרח חרובים ביצים', { learnedPhrases })).toEqual(
      [['חלב', 1, false], ['ממרח חרובים', 1, false], ['ביצים', 1, false]])
    expect(planTypedAdd('חלב ממרח חרובים ביצים', { learnedPhrases }).verify).toBe(false)
  })
})

describe('מיזוג כפילויות לכמות', () => {
  const open = (id: string, text: string, extra: Partial<ExistingItem> = {}): ExistingItem =>
    ({ id, text, done: false, deleted: false, listId: 'main', due: '', cat: 'מוצרי חלב', ...extra })
  const entry = (text: string, extra: Partial<MergeEntry> = {}): MergeEntry =>
    ({ text, qty: 1, due: '', cat: 'מוצרי חלב', ...extra })

  it('פריט קיים פתוח עולה כמות במקום שורה חדשה', () => {
    const plan = planDuplicateMerge([open('a', 'חלב')], [entry('חלב')], { listId: 'main' })
    expect(plan.creates).toEqual([])
    expect(plan.updates).toEqual([{ id: 'a', text: 'חלב', oldQty: 1, newQty: 2, addedQty: 1 }])
    expect(addResultMessage(plan)).toBe('חלב עודכן לכמות 2')
  })
  it('כמות קיימת וכמות נוספת מצטברות', () => {
    const plan = planDuplicateMerge([open('a', 'חלב', { qty: 2 })], [entry('חלב', { qty: 3 })], { listId: 'main' })
    expect(plan.updates[0].newQty).toBe(5)
    expect(addResultMessage(plan)).toBe('חלב עודכן לכמות 5')
  })
  it('מיזוג בתוך אותה הוספה: חלב חלב = חלב ×2, שני חלב חלב = ×3', () => {
    const { items } = splitVoiceText('חלב חלב')
    const plan = planDuplicateMerge([], items.map((i) => entry(i.text, { qty: i.qty })), { listId: 'main' })
    expect(plan.creates).toEqual([entry('חלב', { qty: 2 })])
    const plan3 = planDuplicateMerge([], [entry('חלב', { qty: 2 }), entry('חלב')], { listId: 'main' })
    expect(plan3.creates).toEqual([entry('חלב', { qty: 3 })])
  })
  it('גבינה לבנה כפולה מהקלדה מתמזגת', () => {
    const typedItems = planTypedAdd('גבינה לבנה גבינה לבנה').items
    const plan = planDuplicateMerge([open('g', 'גבינה לבנה')],
      typedItems.map((i) => entry(i.text, { qty: i.qty })), { listId: 'main' })
    expect(plan.creates).toEqual([])
    expect(plan.updates[0].newQty).toBe(3)
  })
  it('נרמול שם: רווחים, ניקוד, אותיות סופיות ופיסוק', () => {
    expect(normalizeItemName('  חָלָב  ')).toBe(normalizeItemName('חלב'))
    expect(normalizeItemName('מלפפון')).toBe(normalizeItemName('מלפפונ'))
    expect(normalizeItemName('גבינה   לבנה.')).toBe(normalizeItemName('גבינה לבנה'))
    const plan = planDuplicateMerge([open('a', 'חלב')], [entry(' חָלָב ')], { listId: 'main' })
    expect(plan.updates.length).toBe(1)
  })
  it('לא ממזג: פריט נקנה, מחוק, רשימה אחרת או סוג אחר', () => {
    const existing = [
      open('done', 'חלב', { done: true }),
      open('gone', 'חלב', { deleted: true }),
      open('other', 'חלב', { listId: 'trip' }),
      open('list', 'חלב', { kind: 'list' }),
    ]
    const plan = planDuplicateMerge(existing, [entry('חלב')], { listId: 'main' })
    expect(plan.creates.length).toBe(1)
    expect(plan.updates).toEqual([])
  })
  it('תאריך יעד או קטגוריה שונים נשארים שורה נפרדת', () => {
    const byDue = planDuplicateMerge([open('a', 'חלב', { due: '2026-12-25' })], [entry('חלב')], { listId: 'main' })
    expect(byDue.creates.length).toBe(1)
    const byCat = planDuplicateMerge([open('a', 'חלב')], [entry('חלב', { cat: 'אחר' })], { listId: 'main' })
    expect(byCat.creates.length).toBe(1)
    const same = planDuplicateMerge(
      [open('a', 'חלב', { due: '2026-12-25' })],
      [entry('חלב', { due: '2026-12-25' })], { listId: 'main' })
    expect(same.updates.length).toBe(1)
  })
  it('כפילויות קיימות לא נמחקות: ממזגים רק לשורה הראשונה', () => {
    const plan = planDuplicateMerge([open('a', 'חלב'), open('b', 'חלב')], [entry('חלב')], { listId: 'main' })
    expect(plan.updates.map((u) => u.id)).toEqual(['a'])
    expect(plan.creates).toEqual([])
  })
  it('הודעות: מיזוג מרובה ומיזוג עם יצירה', () => {
    const multi = planDuplicateMerge(
      [open('a', 'חלב'), open('b', 'ביצים')], [entry('חלב'), entry('ביצים')], { listId: 'main' })
    expect(addResultMessage(multi)).toBe('2 פריטים עודכנו בכמות')
    const mixed = planDuplicateMerge(
      [open('a', 'חלב')], [entry('חלב'), entry('לחם', { cat: 'לחם ומאפים' })], { listId: 'main' })
    expect(addResultMessage(mixed)).toBe('נוספו 1 פריטים, 1 עודכנו בכמות')
    expect(addResultMessage(planDuplicateMerge([], [entry('חלב')], { listId: 'main' }))).toBeNull()
  })
  it('כפתורי כמות: צעד 1, לא יורדים מתחת ל־1', () => {
    expect(nextQty(1, 1)).toBe(2)
    expect(nextQty(2, -1)).toBe(1)
    expect(nextQty(1, -1)).toBe(1)
    expect(nextQty(0.5, -1)).toBe(1)
    expect(nextQty(1.5, -1)).toBe(1)
    expect(nextQty(undefined, 1)).toBe(2)
  })
})

describe('ניחוש קטגוריה כמו באפליקציה החיה', () => {
  it('מזהה קטגוריות נפוצות', () => {
    expect(guessCat('חלב')).toBe('מוצרי חלב')
    expect(guessCat('שמפו')).toBe('טואלטיקה והיגיינה')
    expect(guessCat('סבון כלים')).toBe('ניקיון')
    expect(guessCat('לחם')).toBe('לחם ומאפים')
    expect(guessCat('משהו לא מוכר בכלל')).toBe('')
  })
  it('קטגוריה שמורה גוברת, אחרת מנחשים מהשם', () => {
    expect(itemCategory({ id: '1', text: 'חלב', cat: 'אחר' })).toBe('אחר')
    expect(itemCategory({ id: '2', text: 'חלב' })).toBe('מוצרי חלב')
    expect(itemCategory({ id: '3', text: 'משהו', cat: 'לא קיים' })).toBe('אחר')
  })
})
