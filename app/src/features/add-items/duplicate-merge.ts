/*
 * duplicate-merge.ts (הועתק מ־duplicate-merge.js החי, נוספו טיפוסים בלבד) — מיזוג כפילויות וכמות. מודול ES טהור, בלי תלויות.
 * הוספה של פריט פתוח שכבר קיים באותה רשימה, עם אותו תאריך יעד ואותה
 * קטגוריה, מעלה כמות במקום ליצור שורה חדשה. הבדל בתאריך/קטגוריה נשאר
 * שורה נפרדת, כדי לא למזג בשקט דברים שונים.
 */


export interface ExistingItem {
  id: string; text?: string; qty?: number; done?: boolean; deleted?: boolean;
  kind?: string; listId?: string; due?: string; cat?: string;
}
export interface MergeEntry { text: string; qty: number; due: string; cat: string }
export interface MergeUpdate { id: string; text?: string; oldQty: number; newQty: number; addedQty: number }
export interface MergePlan { creates: MergeEntry[]; updates: MergeUpdate[]; merged: MergeUpdate[] }

const FINAL_LETTERS: Record<string, string> = { "ך": "כ", "ם": "מ", "ן": "נ", "ף": "פ", "ץ": "צ" };

export function normalizeItemName(text: unknown): string {
  return String(text || "")
    .normalize("NFKC")
    .replace(/[\u0591-\u05C7]/g, "")                 // ניקוד
    .replace(/[ךםןףץ]/g, ch => FINAL_LETTERS[ch])    // אותיות סופיות
    .replace(/[״"׳'`]/g, "")                         // גרשיים
    .replace(/[.,;•·:!?()[\]{}<>|/\\_-]+/g, " ")     // פיסוק ומפרידים
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export function validQty(qty: unknown): number {
  return typeof qty === "number" && Number.isFinite(qty) && qty > 0 ? qty : 1;
}

export function formatQty(qty: unknown): string {
  const q = validQty(qty);
  return Number.isInteger(q) ? String(q) : String(Math.round(q * 100) / 100);
}

// כפתורי +/− בשורת הפריט: צעד 1, ולא יורדים מתחת ל־1.
export function nextQty(current: unknown, delta: number): number {
  return Math.max(1, Math.round((validQty(current) + delta) * 100) / 100);
}

function entryKey(entry: { text?: string; due?: string; cat?: string }): string {
  return [normalizeItemName(entry.text), entry.due || "", entry.cat || "אחר"].join("\u0000");
}

/*
 * planDuplicateMerge(existing, entries, { listId })
 * existing: פריטים קיימים {id,text,qty,done,deleted,kind,listId,due,cat}
 * entries:  פריטים להוספה {text,qty,due,cat} (cat/due כבר נפתרו בצד הקורא)
 * מחזיר { creates, updates, merged }:
 * - creates: שורות חדשות ליצור (אחרי איחוד כפילויות בתוך אותה הוספה)
 * - updates: {id,text,oldQty,newQty,addedQty} לעדכון כמות בשורה קיימת
 * - merged:  כמו updates, לצורך הודעה למשתמש
 * כפילויות קיימות בייצור לא נמחקות ולא מתמזגות רטרואקטיבית: ממזגים רק
 * לתוך השורה הפתוחה הראשונה שמתאימה, והשאר נשארות כמו שהן.
 */
export function planDuplicateMerge(existing: ExistingItem[], entries: (string | Partial<MergeEntry>)[], { listId = "main" }: { listId?: string } = {}): MergePlan {
  // איחוד בתוך אותה הוספה: "חלב חלב" = חלב ×2, "שני חלב חלב" = חלב ×3.
  const aggregated: MergeEntry[] = [];
  const byKey = new Map<string, MergeEntry>();
  for (const raw of entries || []) {
    const text = String(typeof raw === "string" ? raw : raw?.text || "").trim();
    if (!text) continue;
    const entry: MergeEntry = {
      text,
      qty: validQty(typeof raw === "string" ? 1 : raw.qty),
      due: (typeof raw === "object" && raw !== null && raw.due) || "",
      cat: (typeof raw === "object" && raw !== null && raw.cat) || "אחר",
    };
    const key = entryKey(entry);
    const prev = byKey.get(key);
    if (prev) prev.qty = Math.round((prev.qty + entry.qty) * 100) / 100;
    else { byKey.set(key, entry); aggregated.push(entry); }
  }

  const open = (existing || []).filter(i =>
    i && i.id && i.kind !== "list" && i.kind !== "purchase" &&
    !i.done && !i.deleted && (i.listId || "main") === listId);

  const creates: MergeEntry[] = [], updates: MergeUpdate[] = [];
  for (const entry of aggregated) {
    const key = entryKey(entry);
    const match = open.find(i => entryKey({
      text: i.text, due: i.due || "", cat: i.cat || "אחר",
    }) === key);
    if (match) {
      const oldQty = validQty(match.qty);
      const newQty = Math.round((oldQty + entry.qty) * 100) / 100;
      updates.push({ id: match.id, text: match.text, oldQty, newQty, addedQty: entry.qty });
    } else {
      creates.push(entry);
    }
  }
  return { creates, updates, merged: updates };
}

/*
 * הודעה קצרה אחרי הוספה, בלי כפתור ביטול. מחזיר null כשאין מיזוג,
 * כדי שהקורא ישמור על ההודעות הקיימות שלו.
 */
export function addResultMessage(plan: MergePlan | null | undefined): string | null {
  const merged = plan?.merged || [];
  const creates = plan?.creates || [];
  if (!merged.length) return null;
  if (!creates.length && merged.length === 1) {
    return `${merged[0].text} עודכן לכמות ${formatQty(merged[0].newQty)}`;
  }
  if (!creates.length) return `${merged.length} פריטים עודכנו בכמות`;
  return `נוספו ${creates.length} פריטים, ${merged.length} עודכנו בכמות`;
}
