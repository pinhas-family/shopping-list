#!/usr/bin/env python3
"""Draw the shopping-list architecture diagram (Hebrew, phone-readable)."""
import base64
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

W, H = 1080, 3320
BG = (243, 247, 252)
BLUE = (31, 111, 208)
DARK = (18, 52, 96)
MID = (70, 110, 160)
LIGHT = (232, 241, 254)
WHITE = (255, 255, 255)
GREEN = (22, 128, 84)
AMBER_BG = (255, 248, 225)
AMBER = (176, 116, 0)

REG = "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf"
BOLD = "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf"

def font(size, bold=False):
    return ImageFont.truetype(BOLD if bold else REG, size)

img = Image.new("RGB", (W, H), BG)
d = ImageDraw.Draw(img)

def text_center(cx, y, s, size, color=DARK, bold=False):
    f = font(size, bold)
    d.text((cx, y), s, font=f, fill=color, anchor="ma", direction="rtl", language="he")
    return y + size + 10

def box(x0, y0, x1, y1, title, lines, fill=WHITE, outline=BLUE, title_color=BLUE, dashed=False):
    if dashed:
        # dashed rounded-ish border
        d.rounded_rectangle([x0, y0, x1, y1], radius=28, fill=fill)
        dash, gap = 18, 12
        x = x0
        while x < x1:
            d.line([x, y0, min(x + dash, x1), y0], fill=outline, width=4)
            d.line([x, y1, min(x + dash, x1), y1], fill=outline, width=4)
            x += dash + gap
        y = y0
        while y < y1:
            d.line([x0, y, x0, min(y + dash, y1)], fill=outline, width=4)
            d.line([x1, y, x1, min(y + dash, y1)], fill=outline, width=4)
            y += dash + gap
    else:
        d.rounded_rectangle([x0, y0, x1, y1], radius=28, fill=fill, outline=outline, width=4)
    cx = (x0 + x1) // 2
    y = text_center(cx, y0 + 22, title, 44, title_color, bold=True)
    for line in lines:
        y = text_center(cx, y + 2, line, 36, DARK)
    return y1

def arrow(x, y0, y1, label=None):
    d.line([x, y0, x, y1 - 18], fill=BLUE, width=6)
    d.polygon([(x - 16, y1 - 20), (x + 16, y1 - 20), (x, y1)], fill=BLUE)
    if label:
        text_center(x + 150, (y0 + y1) // 2 - 20, label, 30, MID)

def section(y, title):
    d.rounded_rectangle([60, y, W - 60, y + 76], radius=38, fill=BLUE)
    text_center(W // 2, y + 12, title, 42, WHITE, bold=True)
    return y + 100

# Title
y = text_center(W // 2, 44, "ארכיטקטורת אפליקציית", 58, DARK, bold=True)
y = text_center(W // 2, y, "רשימת הקניות", 58, DARK, bold=True)
y = text_center(W // 2, y + 4, "הכול חינם · עברית · טלפון", 36, MID)

# Today
y = section(y + 26, "היום — האפליקציה החיה")
box(190, y, W - 190, y + 170, "טלפון המשפחה", ["אפליקציית PWA בעברית", "דיבור, הקלדה, כמות"])
arrow(W // 2, y + 170, y + 240)
y += 240
box(140, y, W - 140, y + 170, "Cloudflare Pages", ["כתובת אחת למשפחה", "pinhas-shopping.pages.dev"])
# split arrows
arrow(300, y + 170, y + 240)
arrow(W - 300, y + 170, y + 240)
y += 240
box(60, y, 510, y + 230, "Firestore", ["רשימות והיסטוריה", "למידה בענן", "משקי בית נפרדים"])
box(570, y, W - 60, y + 230, "Firebase Auth", ["התחברות", "סיסמאות", "שמות משתמש"])
y += 230
box(140, y + 24, W - 140, y + 194, "חוקי אבטחה", ["כל משק בית רואה רק את שלו"], fill=LIGHT)
y += 194
box(140, y + 24, W - 140, y + 264, "Cloudflare Worker", ["איפוס סיסמה בקישור פרטי", "יצירת חשבון — למנהלים בלבד"])
y += 264
box(140, y + 24, W - 140, y + 264, "GitHub + בדיקות CI", ["קוד, בדיקות וגיבוי", "פרסום רק באישור אהוד"])
y += 264

# Permissions
y = section(y + 36, "גבולות הרשאה")
box(60, y, W - 60, y + 300, "מי רואה מה", [
    "אהוד וטלמור מנהלים, לא רואים רשימות של אחרים",
    "בעלים וחבר: רק משק הבית שלהם",
    "מסכי ניהול: למנהלים בלבד",
], fill=AMBER_BG, outline=AMBER, title_color=AMBER)
y += 300

# Future
y = section(y + 36, "הכיוון העתידי — React")
box(90, y, W - 90, y + 330, "ממשק חדש ומודרני", [
    "Vite + React + TypeScript",
    "עיצוב CSS אחיד וכחול",
    "PWA: אופליין וסנכרון",
], fill=WHITE, dashed=True)
arrow(W // 2, y + 330, y + 400)
y += 400
box(90, y, W - 90, y + 330, "אותם נתונים, מעבר בטוח", [
    "אותם Firebase ומשתמשים",
    "בנייה בצד ובדיקה מסך־מסך",
    "החלפה רק באישור, הישנה גיבוי",
], fill=LIGHT, dashed=True)
y += 330

# Footer
d.rounded_rectangle([60, y + 36, W - 60, y + 140], radius=30, fill=GREEN)
text_center(W // 2, y + 58, "חינם: Firebase · Cloudflare · GitHub", 38, WHITE, bold=True)

png_path = Path(__file__).with_name("architecture.png")
img.save(png_path)
# GitHub's text push path cannot carry binary PNG files, so also write the
# exact same image as an SVG with the PNG embedded. GitHub renders this SVG
# inline in architecture-he.md, and it stays in sync by rerunning this script.
encoded = base64.b64encode(png_path.read_bytes()).decode("ascii")
svg = (
    f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" '
    f'viewBox="0 0 {W} {H}" role="img" aria-label="תרשים ארכיטקטורת אפליקציית רשימת הקניות">'
    f'<image width="{W}" height="{H}" href="data:image/png;base64,{encoded}"/></svg>\n'
)
Path(__file__).with_name("architecture.svg").write_text(svg, encoding="utf-8")
print("saved", img.size, "content ends at", y + 140)
