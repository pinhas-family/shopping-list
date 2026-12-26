#!/usr/bin/env python3
"""Draw a one-view system snapshot: components and connections, no steps."""
import os
from PIL import Image, ImageDraw, ImageFont

W, H = 1080, 2180
BG = (243, 247, 252)
BLUE = (31, 111, 208)
DARK = (18, 52, 96)
MID = (70, 110, 160)
LIGHT = (232, 241, 254)
ZONE_CF = (238, 245, 255)
ZONE_FB = (255, 248, 235)
WHITE = (255, 255, 255)
GREEN = (22, 128, 84)
AMBER = (176, 116, 0)
AMBER_BG = (255, 243, 205)

REG = "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf"
BOLD = "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf"

def font(size, bold=False):
    return ImageFont.truetype(BOLD if bold else REG, size)

img = Image.new("RGB", (W, H), BG)
d = ImageDraw.Draw(img)

def tc(cx, y, s, size, color=DARK, bold=False):
    d.text((cx, y), s, font=font(size, bold), fill=color, anchor="ma",
           direction="rtl", language="he")
    return y + size + 10

def label(cx, cy, s, size=30):
    f = font(size, True)
    bbox = d.textbbox((0, 0), s, font=f, direction="rtl", language="he")
    w = bbox[2] - bbox[0] + 36
    h = size + 22
    d.rounded_rectangle([cx - w/2, cy - h/2, cx + w/2, cy + h/2],
                        radius=h/2, fill=WHITE, outline=(190, 212, 240), width=3)
    d.text((cx, cy), s, font=f, fill=MID, anchor="mm", direction="rtl", language="he")

def arrow(points, both=False, color=BLUE, width=6):
    d.line(points, fill=color, width=width, joint="curve")
    # arrowhead at last point, direction from previous point
    import math
    (x0, y0), (x1, y1) = points[-2], points[-1]
    ang = math.atan2(y1 - y0, x1 - x0)
    for da in (2.65, -2.65):
        d.line([x1, y1, x1 + 26*math.cos(ang+da), y1 + 26*math.sin(ang+da)],
               fill=color, width=width)
    if both:
        (x0, y0), (x1, y1) = points[1], points[0]
        ang = math.atan2(y1 - y0, x1 - x0)
        for da in (2.65, -2.65):
            d.line([x1, y1, x1 + 26*math.cos(ang+da), y1 + 26*math.sin(ang+da)],
                   fill=color, width=width)

def zone(x0, y0, x1, y1, title, fill, outline):
    d.rounded_rectangle([x0, y0, x1, y1], radius=36, fill=fill, outline=outline, width=4)
    # title pill
    f = font(38, True)
    bbox = d.textbbox((0, 0), title, font=f, direction="rtl", language="he")
    w = bbox[2] - bbox[0] + 56
    cx = (x0 + x1)//2
    d.rounded_rectangle([cx-w/2, y0-30, cx+w/2, y0+30], radius=30, fill=outline)
    d.text((cx, y0), title, font=f, fill=WHITE, anchor="mm", direction="rtl", language="he")

def comp(x0, y0, x1, y1, title, lines, outline=BLUE, title_color=BLUE, fill=WHITE, title_size=42, line_size=33):
    d.rounded_rectangle([x0, y0, x1, y1], radius=30, fill=fill, outline=outline, width=4)
    cx = (x0+x1)//2
    y = tc(cx, y0+20, title, title_size, title_color, bold=True)
    for line in lines:
        y = tc(cx, y+2, line, line_size, DARK)
    return cx

# Title
y = tc(W//2, 42, "ארכיטקטורת המערכת", 60, DARK, bold=True)
tc(W//2, y+2, "רכיבים וחיבורים במבט אחד", 36, MID)

# Phone / user (top centre)
comp(320, 205, 760, 375, "טלפון / משתמש", ["אפליקציה בעברית", "דיבור · הקלדה · אופליין"])

# Zones
zone(555, 470, 1030, 1120, "Cloudflare", ZONE_CF, BLUE)
zone(50, 470, 525, 1120, "Firebase", ZONE_FB, AMBER)

# Components inside zones
comp(590, 530, 995, 725, "Cloudflare Pages", ["אפליקציית React", "המסך והכתובת למשפחה"])
comp(590, 845, 995, 1060, "Cloudflare Worker", ["שרת קטן למנהלים", "קוד כניסה · איפוס · יצירת חשבון"], line_size=30)
comp(85, 530, 490, 725, "Firebase Auth", ["כניסה למשתמשים", "שם כניסה וסיסמה"], outline=AMBER, title_color=AMBER)
comp(85, 845, 490, 1060, "Firestore", ["רשימות והיסטוריה · פרטיות"], outline=AMBER, title_color=AMBER)

# household mini-boxes inside Firestore
for i, name in enumerate(["משק בית א", "משק בית ב"]):
    x0 = 110 + i*195
    d.rounded_rectangle([x0, 975, x0+175, 1035], radius=16, fill=AMBER_BG, outline=AMBER, width=3)
    d.text((x0+87, 1005), name, font=font(27, True), fill=DARK, anchor="mm",
           direction="rtl", language="he")

# Connections
# Phone <-> Pages
arrow([(740, 375), (905, 435), (905, 530)], both=True)
label(595, 425, "פותח · מסך")
# Pages <-> Auth (login)
arrow([(590, 600), (490, 600)], both=True)
label(540, 560, "כניסה")
# Pages <-> Firestore (lists), elbow down then left
arrow([(700, 725), (700, 790), (490, 920)], both=True)
label(675, 792, "רשימות וסנכרון", size=27)
# Worker <-> Auth (reset/create), elbow up on the left side of worker
arrow([(590, 900), (540, 900), (540, 660), (490, 660)], both=True)
label(468, 792, "קוד, איפוס ויצירה", size=26)
# Pages <-> Worker (admin request), short vertical inside Cloudflare
arrow([(880, 725), (880, 845)], both=True)
label(905, 785, "בקשת מנהל", size=26)

# Chat + Issues (tasks)
comp(590, 1190, 1030, 1385, "צ'אט רשימת הקניות", ["אהוד · החלטות · בדיקה"], outline=MID, title_color=MID, title_size=36, line_size=30)
comp(50, 1190, 555, 1385, "GitHub Issues", ["משימות · בקשות פיצ'ר · באגים", "PRD קצר · סטטוס"], outline=GREEN, title_color=GREEN, title_size=38, line_size=29)
arrow([(590, 1285), (555, 1285)], both=True, color=GREEN)
label(572, 1245, "כרטיסים", size=24)

# GitHub + CI/CD (bottom)
comp(50, 1460, 300, 1655, "GitHub", ["קוד · תיעוד"], outline=MID, title_color=MID, title_size=38)
comp(335, 1460, 725, 1655, "CI · GitHub Actions", ["טסטים · חוקי פרטיות", "בדיקה לפני פרסום"], outline=GREEN, title_color=GREEN, title_size=34, line_size=30)
comp(760, 1460, 1030, 1655, "CD · פרסום ידני", ["רק באישור אהוד", "לא אוטומטי"], outline=AMBER, title_color=AMBER, title_size=34, line_size=30)
arrow([(300, 1555), (335, 1555)], both=False, color=MID)
arrow([(725, 1555), (760, 1555)], both=False, color=GREEN)
arrow([(300, 1385), (300, 1460)], both=True, color=GREEN)
label(300, 1422, "משימה לקוד", size=24)
label(742, 1685, "ירוק", size=24)
# Manual deploy up the right edge to Cloudflare Pages
arrow([(1030, 1555), (1055, 1555), (1055, 625), (995, 625)], both=False, color=AMBER)
label(700, 1720, "פרסום ידני ל־Cloudflare Pages", size=28)
tc(W//2, 1775, "אין פרסום אוטומטי לייצור", 36, AMBER, bold=True)
comp(100, 1850, 980, 1970, "סדר העבודה", ["כרטיס ← תצוגה מקדימה ← בדיקה ← אישור ← פרסום"], outline=MID, title_color=MID, title_size=36, line_size=29)

# Footer
d.rounded_rectangle([60, 2010, W-60, 2110], radius=30, fill=GREEN)
tc(W//2, 2034, "הכול חינם · Cloudflare מציג · Firebase שומר", 37, WHITE, bold=True)

here = os.path.dirname(os.path.abspath(__file__))
out = os.path.join(here, "system-snapshot.png")
img.save(out)
print("saved", out, img.size)
import base64
b64 = base64.b64encode(open(out, "rb").read()).decode()
svg = f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}"><image width="{W}" height="{H}" href="data:image/png;base64,{b64}"/></svg>\n'
open(os.path.join(here, "system-snapshot.svg"), "w").write(svg)
print("saved system-snapshot.svg")
