/*
 * voice-split.ts (הועתק מ־voice-split.js החי, נוספו טיפוסים בלבד) — פיצול הכתבה קולית בעברית. מודול ES טהור, בלי תלויות.
 * עיקרון: מילון מוצרים + חיפוש ההתאמה הארוכה ביותר.
 * ביטויים נלמדים (learnedPhrases) מקבלים עדיפות על המילון הבסיסי.
 * קטע שלא נמצא במילון מסומן unclear=true, כדי שהמשתמש יאמת אותו.
 * למידה בענן: learnedPhrases מגיע ממסמך הלמידה של משק הבית.
 */


export interface VoiceItem { text: string; qty: number; unclear: boolean; source: string }
export interface SplitOptions { learnedPhrases?: string[] }
export interface SplitResult { items: VoiceItem[]; unclearCount: number }
export interface TypedPlan extends SplitResult {
  verify: boolean; due: string; manualCat: string | null;
}
export interface LearningDelta { add: string[]; remove: string[] }
interface PhraseSet { set: Set<string>; maxWords: number }

  // ---------- מילון מוצרים התחלתי ----------
  // מוצרים של מילה אחת, שתיים ושלוש מילים. ההתאמה הארוכה ביותר מנצחת,
  // לכן "גבינה לבנה" לא תתפצל ל"גבינה" + "לבנה".
  const DICTIONARY = [
    // מוצרי חלב וביצים
    "חלב", "חלב סויה", "חלב שקדים", "חלב שיבולת שועל", "חלב דל לקטוז",
    "גבינה", "גבינה לבנה", "גבינה צהובה", "גבינה בולגרית", "גבינת שמנת",
    "גבינת עיזים", "גבינת קוטג", "קוטג", "שמנת", "שמנת חמוצה", "שמנת מתוקה",
    "יוגורט", "לבן", "חמאה", "מרגרינה", "ביצים", "ביצה", "מעדן", "מילקי",
    "שוקו", "מוצרלה", "פטה", "קשקבל", "לאבנה", "ריקוטה", "פרמזן", "גאודה",
    "מסקרפונה", "אשל", "דנונה", "אקטימל", "גבינה מגורדת", "פרוסות גבינה",
    // לחם ומאפים
    "לחם", "לחם מלא", "לחם לבן", "לחם שיפון", "לחמניות", "לחמניה", "פיתות",
    "פיתה", "חלה", "בגט", "קרואסון", "עוגה", "עוגיות", "קרקרים", "טורטיות",
    "לאפות", "בייגלה", "צנימים", "פריכיות", "פריכיות אורז",
    // ירקות ופירות
    "עגבניות", "עגבניה", "מלפפונים", "מלפפון", "מלפפון חמוץ", "מלפפונים חמוצים",
    "בצל", "בצל ירוק", "בצל סגול", "שום", "תפוחי אדמה", "תפוח אדמה", "בטטה",
    "בטטות", "גזר", "גזרים", "פלפל", "פלפל אדום", "פלפל חריף", "חסה", "כרוב",
    "כרובית", "ברוקולי", "קישואים", "חציל", "חצילים", "אבוקדו", "לימון",
    "לימונים", "תפוחים", "תפוח", "בננות", "בננה", "תפוזים", "תפוז", "ענבים",
    "אבטיח", "מלון", "אגסים", "אפרסקים", "שזיפים", "תותים", "מנגו", "אננס",
    "פטריות", "תירס", "אפונה", "שעועית ירוקה", "סלק", "צנון", "פטרוזיליה",
    "כוסברה", "שמיר", "נענע", "בזיליקום", "רוקט", "תרד", "דלעת", "זיתים",
    "זיתים ירוקים", "זיתים שחורים",
    // בשר, עוף ודגים
    "עוף", "חזה עוף", "שוקיים", "כנפיים", "בשר טחון", "בקר", "סטייק",
    "המבורגר", "נקניקיות", "נקניק", "פסטרמה", "שניצל", "שניצלים", "דג",
    "סלמון", "טונה", "סרדינים", "מקרל", "בשר", "כבש", "הודו", "חזה הודו",
    "קציצות", "קבב", "צלי",
    // מזווה יבש
    "אורז", "אורז מלא", "פסטה", "ספגטי", "מקרוני", "קוסקוס", "בורגול",
    "קינואה", "עדשים", "חומוס", "שעועית", "קמח", "קמח מלא", "סוכר", "סוכר חום",
    "מלח", "פלפל שחור", "שמן", "שמן זית", "שמן קנולה", "חומץ", "רוטב סויה",
    "רוטב עגבניות", "רסק עגבניות", "קטשופ", "מיונז", "חרדל", "טחינה",
    "חומוס מוכן", "ממרח שוקולד", "שוקולד", "דבש", "ריבה", "קפה", "קפה נמס",
    "תה", "קקאו", "שיבולת שועל", "קורנפלקס", "גרנולה", "אגוזים", "שקדים",
    "בוטנים", "חטיף", "במבה", "ביסלי", "ציפס", "פופקורן", "שימורים",
    "תירס שימורים", "אפונה שימורים", "קרם קוקוס", "חלב קוקוס", "סילאן",
    "חמאת בוטנים", "אבקת אפייה", "שמרים", "וניל", "קינמון", "פפריקה",
    "כורכום", "כמון", "זעתר", "אורגנו",
    // קפואים
    "גלידה", "פיצה קפואה", "בצק עלים", "שניצלונים", "נאגטס", "בורקס",
    "מלוואח", "גחנון", "ירקות קפואים", "ציפס קפוא",
    // שתייה
    "מים", "מים מינרליים", "סודה", "קולה", "מיץ", "מיץ תפוזים", "מיץ תפוחים",
    "לימונדה", "בירה", "יין", "יין אדום", "יין לבן", "משקה אנרגיה", "נקטר",
    // ניקיון ובית
    "נייר טואלט", "מגבות נייר", "מגבונים", "מגבונים לחים", "אבקת כביסה",
    "מרכך כביסה", "נוזל כביסה", "סבון", "סבון כלים", "נוזל כלים", "אקונומיקה",
    "חומר ניקוי", "שקיות אשפה", "שקיות", "נייר אלומיניום", "ניילון נצמד",
    "נייר אפייה", "ספוגים", "מטליות", "מטלית", "אבקת מדיח", "טבליות מדיח",
    "מסיר שומנים", "מנקה אסלות", "מרכך", "שמפו", "סבון גוף", "משחת שיניים",
    "מברשת שיניים", "דאודורנט", "קרם ידיים", "קרם גוף", "חיתולים", "מגבוני תינוקות",
    "תחבושות", "טמפונים", "צמר גפן", "מקלות אוזניים", "סכיני גילוח", "קצף גילוח",
    "מי פה", "חוט דנטלי",
    // שונות
    "סוללות", "נורות", "נר", "נרות", "גפרורים", "מצית", "פרחים", "אוכל לכלב",
    "אוכל לחתול", "חול לחתול",
  ];

  // מילות כמות בעברית -> מספר
  const QUANTITY_WORDS: Record<string, number> = {
    "אחד": 1, "אחת": 1,
    "שניים": 2, "שני": 2, "שתיים": 2, "שתי": 2, "זוג": 2,
    "שלושה": 3, "שלוש": 3,
    "ארבעה": 4, "ארבע": 4,
    "חמישה": 5, "חמש": 5,
    "שישה": 6, "שש": 6,
    "שבעה": 7, "שבע": 7,
    "שמונה": 8,
    "תשעה": 9, "תשע": 9,
    "עשרה": 10, "עשר": 10,
    "חצי": 0.5,
  };

  // מילות יחידה שנשארות צמודות לפריט הקודם, למשל "חלב ליטר"
  const UNIT_WORDS = new Set(["ליטר", "קילו", "קילוגרם", "גרם", "חבילה", "חבילות", "קופסה", "קופסאות", "בקבוק", "בקבוקים", "שקית", "שקיות", "אריזה", "מארז"]);

  function normalize(text: unknown): string {
    return String(text || "")
      .replace(/[\u0591-\u05C7]/g, "")          // ניקוד
      .replace(/[״"׳']/g, "")                    // גרשיים
      .replace(/\s+/g, " ")
      .trim();
  }

  // פיצול ראשוני לפי סימני פיסוק שהמשתמש כן אמר/כתב.
  // פסיק עשרוני (1.5) לא מפצל.
  function splitByPunctuation(text: unknown): string[] {
    return normalize(text)
      .split(/(?<!\d)[.,;•·\n\r]+(?!\d)|(?<=\d)[;•·\n\r]+/)
      .map((s) => s.trim())
      .filter(Boolean);
  }

  function phraseSet(phrases?: string[]): PhraseSet {
    const set = new Set<string>();
    let maxWords = 1;
    for (const p of phrases || []) {
      const n = normalize(p);
      if (!n) continue;
      set.add(n);
      maxWords = Math.max(maxWords, n.split(" ").length);
    }
    return { set, maxWords };
  }

  const baseDict = phraseSet(DICTIONARY);

  // ניסיון התאמה במיקום i: קודם ביטויים נלמדים (עדיפות), אחר כך מילון.
  // בכל מקור מחפשים מהארוך לקצר. מחזיר {len, source} או null.
  function matchAt(words: string[], i: number, learned: PhraseSet): { len: number; source: string } | null {
    for (const [dict, source] of [[learned, "learned"], [baseDict, "dictionary"]] as [PhraseSet, string][]) {
      const maxLen = Math.min(dict.maxWords, words.length - i);
      for (let len = maxLen; len >= 1; len--) {
        const candidate = words.slice(i, i + len).join(" ");
        if (dict.set.has(candidate)) return { len, source };
      }
    }
    return null;
  }

  function quantityAt(words: string[], i: number): { qty: number; len: number } | null {
    const w = words[i];
    if (/^\d+(\.\d+)?$/.test(w)) return { qty: Number(w), len: 1 };
    if (Object.prototype.hasOwnProperty.call(QUANTITY_WORDS, w)) {
      return { qty: QUANTITY_WORDS[w], len: 1 };
    }
    return null;
  }

  // קילוף ו' החיבור מתחילת מילה אם השאר מוכר: "וביצים" -> "ביצים"
  function stripConjunction(words: string[], i: number, learned: PhraseSet): void {
    const w = words[i];
    if (w.length > 2 && w[0] === "ו") {
      const stripped = [w.slice(1), ...words.slice(i + 1)];
      if (matchAt(stripped, 0, learned) || quantityAt(stripped, 0)) {
        words[i] = w.slice(1);
      }
    }
  }

  function splitSegment(segment: string, learned: PhraseSet): VoiceItem[] {
    const words = segment.split(" ").filter(Boolean);
    const items: VoiceItem[] = [];
    let i = 0;
    let pendingQty: number | null = null;

    while (i < words.length) {
      stripConjunction(words, i, learned);

      // כמות לפני מוצר: "שני חלב", "3 ביצים"
      const q = quantityAt(words, i);
      if (q && i + q.len < words.length) {
        // כמות תקפה רק אם אחריה בא מוצר מוכר/נלמד, אחרת זו מילה רגילה
        const after = [...words];
        stripConjunction(after, i + q.len, learned);
        if (matchAt(after, i + q.len, learned)) {
          pendingQty = q.qty;
          i += q.len;
          continue;
        }
      }

      const m = matchAt(words, i, learned);
      if (m) {
        let text = words.slice(i, i + m.len).join(" ");
        let next = i + m.len;
        // יחידה צמודה: "חלב ליטר", "גבינה לבנה קופסה"
        if (next < words.length && UNIT_WORDS.has(words[next]) && !matchAt(words, next, learned)) {
          text += " " + words[next];
          next += 1;
        }
        // כמות אחרי מוצר: "חלב 2", כולל יחידה אחרי הכמות: "חלב 1.5 ליטר"
        let qty = pendingQty;
        if (qty == null && next < words.length && /^\d+(\.\d+)?$/.test(words[next])) {
          qty = Number(words[next]);
          next += 1;
          if (next < words.length && UNIT_WORDS.has(words[next]) && !matchAt(words, next, learned)) {
            text += " " + words[next];
            next += 1;
          }
        }
        items.push({ text, qty: qty == null ? 1 : qty, unclear: false, source: m.source });
        pendingQty = null;
        i = next;
        continue;
      }

      // לא מוכר: אוספים רצף מילים לא מוכרות עד המוצר המוכר הבא,
      // ומסמנים כ"לא ברור" לאימות המשתמש.
      const start = i;
      while (i < words.length) {
        stripConjunction(words, i, learned);
        if (i > start && matchAt(words, i, learned)) break;
        if (i > start && quantityAt(words, i) && matchAt(words, i + 1, learned)) break;
        i += 1;
      }
      items.push({
        text: words.slice(start, i).join(" "),
        qty: pendingQty == null ? 1 : pendingQty,
        unclear: true,
        source: "unknown",
      });
      pendingQty = null;
    }
    return items;
  }

  /*
   * splitVoiceText(text, options)
   * options.learnedPhrases: מערך ביטויים שהמשתמש אישר בעבר (עדיפות על המילון).
   * מחזיר { items: [{text, qty, unclear, source}], unclearCount }
   */
  function splitVoiceText(text: unknown, options?: SplitOptions): SplitResult {
    const learned = phraseSet((options && options.learnedPhrases) || []);
    const items: VoiceItem[] = [];
    for (const segment of splitByPunctuation(text)) {
      items.push(...splitSegment(segment, learned));
    }
    return { items, unclearCount: items.filter((it) => it.unclear).length };
  }

  /*
   * splitTypedText(text, options) — הקלדה ידנית.
   * בלי פסיקים: אותו פיצול חכם כמו בדיבור.
   * עם פסיקים/נקודות מפורשים: שומרים על התנהגות ההקלדה הקיימת.
   * קטע מופרד בפסיק שהוא כולו לא מוכר נחשב פריט אחד שהמשתמש הפריד
   * בעצמו, ולכן לא שואלים עליו. קטע מעורב (מוכר + לא מוכר) עדיין
   * מסומן לאימות, כי הגבול בתוכו לא ברור.
   * הדבקה מרובת שורות מומרת לפסיקים בטופס לפני הקריאה לכאן.
   */
  function splitTypedText(text: unknown, options?: SplitOptions): SplitResult {
    const raw = String(text || "");
    const hasExplicitSeparator = /[.,،，;؛•·。…\r\n\u2028\u2029]/u.test(
      raw.replace(/\d[.,،，](?=\d)/gu, ""));
    const segments = (raw.match(/(?:\d[.,،，](?=\d)|[^.,،，;؛•·。…\r\n\u2028\u2029])+/gu) || [])
      .map((part) => part.trim()).filter(Boolean);
    const items: VoiceItem[] = [];
    for (const segment of segments) {
      const parsed = splitVoiceText(segment, options).items;
      if (hasExplicitSeparator && parsed.length === 1 && parsed[0].unclear) {
        items.push({ ...parsed[0], unclear: false, source: "typed" });
      } else {
        items.push(...parsed);
      }
    }
    return { items, unclearCount: items.filter((it) => it.unclear).length };
  }

  /*
   * planTypedAdd(text, {due, manualCat, learnedPhrases})
   * תוכנית הוספה מהקלדה: הפריטים, האם צריך מסך אימות, ותאריך היעד
   * והקטגוריה הידנית מהטופס, שנשמרים עד לאישור במסך האימות.
   */
  function planTypedAdd(text: unknown, options?: SplitOptions & { due?: string; manualCat?: string | null }): TypedPlan {
    const opts = options || {};
    const { items, unclearCount } = splitTypedText(text, opts);
    return {
      items,
      unclearCount,
      verify: shouldVerifyVoiceItems(items),
      due: opts.due || "",
      manualCat: opts.manualCat || null,
    };
  }

  // מסך אימות מופיע רק כשיש פריט לא ברור, או פיצול חריג (>20 פריטים).
  function shouldVerifyVoiceItems(items: VoiceItem[]): boolean {
    return items.length > 20 || items.some((it) => it.unclear);
  }

  // תג כמות לתצוגה ולהיסטוריה: "×2" רק כששונה מ־1.
  function qtyLabel(qty?: number): string {
    return typeof qty === "number" && qty > 0 && qty !== 1 ? "×" + qty : "";
  }

  // פעולות מסך האימות כפונקציות טהורות (מחזירות מערך חדש).
  function mergeVoiceItems(items: VoiceItem[], idx: number): VoiceItem[] {
    if (idx < 0 || idx >= items.length - 1) return items.slice();
    const out = items.slice();
    out.splice(idx, 2, {
      text: items[idx].text + " " + items[idx + 1].text,
      qty: items[idx].qty, unclear: false, source: "user",
    });
    return out;
  }
  function splitVoiceItem(items: VoiceItem[], idx: number): VoiceItem[] {
    const item = items[idx];
    if (!item || !item.text.includes(" ")) return items.slice();
    const out = items.slice();
    out.splice(idx, 1, ...item.text.split(" ").filter(Boolean).map((w) => ({
      text: w, qty: 1, unclear: false, source: "user",
    })));
    return out;
  }
  function removeVoiceItem(items: VoiceItem[], idx: number): VoiceItem[] {
    return items.filter((_, i) => i !== idx);
  }
  function setVoiceQty(items: VoiceItem[], idx: number, qty: number): VoiceItem[] {
    const n = Number(qty); const clean = Math.min(999, Math.max(0.5, Number.isFinite(n) ? n : 1));
    return items.map((it, i) => i === idx ? { ...it, qty: clean } : it);
  }

  // ---------- למידה בענן: עזרי לקוח טהורים ----------
  const MAX_LEARNED_PHRASES = 500;
  function cleanLearnedPhrase(text: unknown): string {
    const n = normalize(text);
    if (!n || n.length > 60 || n.split(" ").length > 4) return "";
    return n;
  }
  function sanitizeLearnedPhrases(phrases: unknown): string[] {
    const out: string[] = [], seen = new Set<string>();
    for (const p of Array.isArray(phrases) ? phrases : []) {
      if (typeof p !== "string") continue;
      const n = cleanLearnedPhrase(p);
      if (!n || seen.has(n)) continue;
      seen.add(n); out.push(n);
      if (out.length >= MAX_LEARNED_PHRASES) break;
    }
    return out;
  }
  // מה ללמוד ממסך האימות: פריטים שהיו לא־ברורים ואושרו כמוצר אחד,
  // ומיזוגים שהמשתמש עשה (source=user). מה לשכוח: ביטוי נלמד שפוצל.
  function learningDelta(initialItems: VoiceItem[], finalItems: VoiceItem[], learnedPhrases: string[]): LearningDelta {
    const learned = new Set(sanitizeLearnedPhrases(learnedPhrases));
    const finalTexts = new Set((finalItems || []).map((i) => normalize(i.text)));
    const add = new Set<string>(), remove = new Set<string>();
    for (const item of finalItems || []) {
      const n = cleanLearnedPhrase(item.text);
      if (!n) continue;
      const wasUnclear = (initialItems || []).some(
        (i) => i.unclear && normalize(i.text) === n);
      if (wasUnclear || (item.source === "user" && n.includes(" "))) {
        if (!learned.has(n)) add.add(n);
      }
    }
    for (const phrase of learned) {
      const wasPresent = (initialItems || []).some(
        (i) => normalize(i.text) === phrase);
      if (wasPresent && !finalTexts.has(phrase)) remove.add(phrase);
    }
    return { add: [...add], remove: [...remove] };
  }
  function mergeLearnedPhrases(existing: unknown, delta: LearningDelta | null | undefined): string[] {
    const remove = new Set(sanitizeLearnedPhrases(delta && delta.remove));
    let out = sanitizeLearnedPhrases(existing).filter((p) => !remove.has(p));
    const seen = new Set(out);
    for (const p of sanitizeLearnedPhrases(delta && delta.add)) {
      if (seen.has(p) || out.length >= MAX_LEARNED_PHRASES) continue;
      seen.add(p); out.push(p);
    }
    return out;
  }

export {
  splitVoiceText, splitTypedText, planTypedAdd, shouldVerifyVoiceItems, qtyLabel,
  mergeVoiceItems, splitVoiceItem, removeVoiceItem, setVoiceQty,
  MAX_LEARNED_PHRASES, cleanLearnedPhrase, sanitizeLearnedPhrases,
  learningDelta, mergeLearnedPhrases,
  DICTIONARY, normalize,
};
