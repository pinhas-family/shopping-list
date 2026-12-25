# ארכיטקטורת המערכת

**Cloudflare מציג, Firebase בודק ושומר.**

![ארכיטקטורת המערכת](system-snapshot.svg)

הרכיבים והחיבורים ביניהם במבט אחד: טלפון המשפחה, Cloudflare Pages עם האפליקציה, שרת קטן ב־Cloudflare לקוד כניסה חד־פעמי, איפוס סיסמה ויצירת חשבון, Firebase Auth לכניסה, Firestore לרשימות עם משקי בית נפרדים וחוקי פרטיות, ו־GitHub לקוד ולתיעוד.

מקור התמונה: [draw_snapshot.py](draw_snapshot.py). הסקריפט יוצר גם `system-snapshot.png` מקומי וגם `system-snapshot.svg` לגיט עם אותה תמונה מוטמעת.

חזרה ל[מסמך הארכיטקטורה](architecture-he.md).
