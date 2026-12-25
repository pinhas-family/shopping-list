#!/usr/bin/env python3
"""Draw the login-flow diagram (Hebrew, phone-readable, unified blue)."""
import base64
import os
from PIL import Image, ImageDraw, ImageFont

W, H = 1080, 2060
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
    d.text((cx, y), s, font=font(size, bold), fill=color, anchor="ma",
           direction="rtl", language="he")
    return y + size + 12

def box(x0, y0, x1, y1, title, lines, fill=WHITE, outline=BLUE, title_color=BLUE):
    d.rounded_rectangle([x0, y0, x1, y1], radius=30, fill=fill, outline=outline, width=4)
    cx = (x0 + x1) // 2
    y = text_center(cx, y0 + 24, title, 46, title_color, bold=True)
    for line in lines:
        y = text_center(cx, y + 2, line, 38, DARK)
    return y1

def arrow(x, y0, y1):
    d.line([x, y0, x, y1 - 20], fill=BLUE, width=7)
    d.polygon([(x - 18, y1 - 22), (x + 18, y1 - 22), (x, y1)], fill=BLUE)

def step(y, num, title, lines, fill=WHITE, outline=BLUE, title_color=BLUE):
    # numbered circle on the right (RTL start)
    box(90, y, W - 90, y + 210, title, lines, fill=fill, outline=outline,
        title_color=title_color)
    cx, cy, r = W - 90, y + 105, 44
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=BLUE, outline=WHITE, width=5)
    d.text((cx, cy), str(num), font=font(46, True), fill=WHITE, anchor="mm")
    return y + 210

y = text_center(W // 2, 48, "איך הכניסה עובדת", 62, DARK, bold=True)
y = text_center(W // 2, y + 2, "Cloudflare מציג · Firebase בודק ושומר", 38, MID)
y += 30

y = step(y, 1, "פותחים את האפליקציה", ["מ־Cloudflare — זה רק המסך"])
arrow(W // 2, y, y + 70); y += 70
y = step(y, 2, "מקלידים שם כניסה וסיסמה", ["במסך הכניסה בטלפון"])
arrow(W // 2, y, y + 70); y += 70
y = step(y, 3, "Firebase בודק", ["השם והסיסמה נכונים?"], fill=LIGHT)
arrow(W // 2, y, y + 70); y += 70
y = step(y, 4, "אישור כניסה", ["Firebase נותן אישור לאפליקציה"])
arrow(W // 2, y, y + 70); y += 70
y = step(y, 5, "רק הרשימות שלי", ["מביא רק את רשימות משק הבית שלי",
                                   "חוקי פרטיות חוסמים אחרים"],
         fill=AMBER_BG, outline=AMBER, title_color=AMBER)
y += 44
box(90, y, W - 90, y + 230, "שכחת סיסמה?", [
    "שרת קטן ב־Cloudflare יוצר",
    "קישור איפוס פרטי, למנהלים בלבד",
], fill=LIGHT)
y += 230 + 40
d.rounded_rectangle([60, y, W - 60, y + 110], radius=30, fill=GREEN)
text_center(W // 2, y + 26, "הכול חינם · Firebase · Cloudflare", 40, WHITE, bold=True)
y += 110

here = os.path.dirname(os.path.abspath(__file__))
png = os.path.join(here, "login-flow.png")
img.save(png)
b64 = base64.b64encode(open(png, "rb").read()).decode()
svg = (f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" '
       f'viewBox="0 0 {W} {H}"><image width="{W}" height="{H}" '
       f'href="data:image/png;base64,{b64}"/></svg>')
open(os.path.join(here, "login-flow.svg"), "w").write(svg)
print("saved", img.size, "content ends at", y)
