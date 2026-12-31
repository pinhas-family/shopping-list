# אפליקציית React — רשימת קניות משפחתית

זהו קוד האפליקציה החיה. הוא נשמר במאגר GitHub בתיקיית `app/`, לא רק
בסביבת עבודה מקומית. כל שינוי נעשה בבראנץ וב־PR, ופרסום לייצור נעשה
רק אחרי בדיקת אהוד ואישורו המפורש.

- כתובת למשפחה: https://pinhas-shopping.pages.dev/
- תצוגה מקדימה: https://pinhas-shopping-react.pages.dev/
- סטאק: Vite + React + TypeScript, CSS משלנו, עברית RTL, PWA.
- Firebase: כניסה, Firestore, חוקי פרטיות, סנכרון ואופליין.
- Cloudflare Pages: אירוח. Worker נמצא בתיקיית `worker/` בשורש המאגר.

## הרצה ובדיקה

מהשורש:

```bash
npm test        # טסטי מאגר + טסטי React
npm run build   # בניית React ל־app/dist
npm run size    # תקציב גודל, כולל בניית React אמיתית
npm run dev     # פיתוח מקומי של React
```

או מתוך `app/`:

```bash
npm ci
npm test
npm run build
```

## מבנה

- `src/features/` — כל פיצ'ר בתיקייה שלו, טסטים ליד הקוד.
- `src/shared/` — רק קוד משותף באמת: Firebase, מודל, תאריכים, עיצוב ורכיבי UI.
- `public/` — אייקון ו־`_headers`.
- `assets/*.b64` — סרטוני ותמונות התקנה בינאריים כטקסט base64, כי כלי
  ההעלאה למאגר מעלה טקסט בלבד. `npm run build` ו־`npm run dev` משחזרים
  אותם ל־`public/` ובודקים SHA-256 מול הקבצים החיים.
- `dist/` ו־`node_modules/` אינם נשמרים בגיט.

בלי סודות בקוד. תצורת Firebase בדפדפן ציבורית; ההגנה היא בחוקי Firestore
וב־Firebase Auth.
