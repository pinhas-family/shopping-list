# ארכיטקטורת המערכת

**Cloudflare מציג, Firebase בודק ושומר.**

![ארכיטקטורת המערכת](system-snapshot.svg)

הרכיבים והחיבורים ביניהם במבט אחד: טלפון המשפחה, Cloudflare Pages עם האפליקציה, שרת קטן ב־Cloudflare לקוד כניסה חד־פעמי, איפוס סיסמה ויצירת חשבון, Firebase Auth לכניסה, Firestore לרשימות עם משקי בית נפרדים וחוקי פרטיות, ו־GitHub לקוד ולתיעוד.

## CI/CD

- **CI — GitHub Actions:** מריץ טסטים ובדיקות חוקי פרטיות לפני פרסום.
- **CD — פרסום ידני:** הפרסום ל־Cloudflare Pages נעשה ידנית ורק באישור אהוד, אחרי בדיקה בתצוגה המקדימה. אין פרסום אוטומטי לייצור.

מקור התמונה: [draw_snapshot.py](draw_snapshot.py). הסקריפט יוצר גם `system-snapshot.png` מקומי וגם `system-snapshot.svg` לגיט עם אותה תמונה מוטמעת.

חזרה ל[מסמך הארכיטקטורה](architecture-he.md).
