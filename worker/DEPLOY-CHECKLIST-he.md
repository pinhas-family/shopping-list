<div dir="rtl" lang="he">

# רשימת פריסה: Worker לקישור איפוס סיסמה (הכנה בלבד — לא נפרס)

המטרה: כפתור באפליקציה שיוצר קישור איפוס חד־פעמי, בלי מייל ובלי חיוב.
Firebase נשאר Spark חינמי. Cloudflare Workers Free, תת־דומיין
`ehud-pinhas2.workers.dev`, שם ה־Worker: `shopping-reset-link`.
הכתובת אחרי פריסה: `https://shopping-reset-link.ehud-pinhas2.workers.dev`

**לא פורסים בלי אישור מפורש של אהוד, ולא לפני בדיקות אמולטור ירוקות.**

## מה האפליקציה תעשה

1. אהוד מחובר כאדמין ולוחץ באפליקציה "צור קישור איפוס" ליד החבר.
2. האפליקציה שולחת ל־Worker בקשת POST עם טוקן הכניסה של אהוד
   (`Authorization: Bearer <idToken>`) וגוף `{"email":"name@pinhas.shoppinglist"}`.
3. ה־Worker מאמת חתימה/מנפיק/קהל/תוקף ושהמייל ברשימת האדמינים,
   יוצר קישור איפוס דרך Identity Toolkit ומחזיר `{"link":"..."}`.
4. האפליקציה מציגה את הקישור; אהוד שולח בוואטסאפ אישי בלבד.
5. המקבל פותח את הקישור, מגיע לדף האיפוס באפליקציה ומגדיר סיסמה חדשה.
   הקישור חד־פעמי ומוגבל בזמן; לא רושמים אותו בלוגים.

## משתנים וסודות (שמות בלבד, בלי ערכים בקוד/במאגר)

משתנים רגילים ב־`wrangler.toml`: `FIREBASE_PROJECT_ID`,
`ALLOWED_ORIGIN` (רק מקור האפליקציה), `CONTINUE_URL` (דף האיפוס).

סודות ב־Cloudflare בלבד (`wrangler secret put` או Dashboard →
Worker → Settings → Variables and Secrets → Add → Secret):

- `FIREBASE_SERVICE_ACCOUNT_JSON` — JSON של חשבון שירות Firebase.
- `ADMIN_EMAILS` — מיילי אדמין מופרדים בפסיק.

## צעדי הקמה (בהדרכה, עם אהוד)

1. ב־Firebase Console → Project settings → Service accounts →
   Generate new private key. הקובץ שיורד הוא סוד: לא שולחים בצ'אט,
   לא שמים ב־GitHub ולא באפליקציה. עדיף חשבון שירות ייעודי בהרשאה
   מינימלית לניהול משתמשי Auth בלבד, לא Owner.
2. מתחברים ל־Cloudflare מהמחשב: `npx wrangler login` (אהוד מאשר בדפדפן).
3. מגדירים סודות בלי להדפיס אותם למסך/ללוג:
   `npx wrangler secret put FIREBASE_SERVICE_ACCOUNT_JSON`
   `npx wrangler secret put ADMIN_EMAILS`
4. בודקים בלי לפרוס: `npx wrangler deploy --dry-run`.
5. רק אחרי אישור: `npx wrangler deploy`.
6. בדיקת עשן: בקשה בלי טוקן → 401; טוקן של לא־אדמין → 403;
   מקור זר → 403; אדמין → קישור תקף לחשבון בדיקה.
7. מוחקים את קובץ מפתח השירות מהמחשב אחרי ההזנה, או שומרים אותו
   רק בכספת סיסמאות. אם דלף — מבטלים אותו מיד ב־Console ויוצרים חדש.

## חזרה לאחור (Rollback)

- כיבוי מיידי: Cloudflare Dashboard → Workers & Pages →
  `shopping-reset-link` → Settings → כיבוי כתובת workers.dev,
  או מחיקת ה־Worker לגמרי (`npx wrangler delete`).
- ביטול סודות: מחיקת הסודות מה־Worker וביטול מפתח השירות
  ב־Firebase Console. בלי המפתח אין יצירת קישורים.
- האפליקציה עצמה ממשיכה לעבוד כרגיל; רק כפתור האיפוס לא יפעל.

## גבולות חינם

Workers Free: 100,000 בקשות ביום. שימוש משפחתי של קישורי איפוס
הוא בקשות בודדות בחודש. לא מוסיפים אמצעי תשלום ולא משדרגים.

## תיקון #101 לפני פרסום Worker

- לוודא שלחשבון השירות של ה־Worker יש קריאה מינימלית למסמכי `admins/*` בלבד, בנוסף להרשאות הקיימות. בלי קריאה זו מנהל משק בית לא יוכל להפיק קוד/איפוס גם לחבר רגיל, כי הבדיקה נכשלת סגור; אדמין כללי ממשיך לעבוד.
- סדר בטוח: גיבוי חוקים ו־Worker, הרשאת קריאה ל־`admins/*`, פרסום חוקים #102, פרסום Worker #101, בדיקה שמנהל בית עוזר לחבר רגיל ונחסם מול אדמין כללי, ובדיקת הצטרפות מהזמנה.

</div>
