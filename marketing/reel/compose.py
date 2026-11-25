"""TeamX reel: "The Cabinet" (44 s, 1080x1920).

Theme: a boardroom seen from above. Five AI members sit at a round table, light up when they speak,
and the app is shown in a desktop window. Sound: warm pad, slow beat, gavel knocks, seat chimes,
typing clicks for drafting, check ticks for the rules, a success arpeggio for approval.

Usage:  python compose.py --preview 2 6 13 21 33 42     (contact frames into work/preview)
        python compose.py                               (renders teamx-reel.mp4 here)
All screens use invented demo data (see seed_demo.js).
"""
import math
import os
import subprocess
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

import reelkit as rk
from reelkit import W, H, FPS, A, ease, ease_out, ramp, font, rich_text, chip, mix

HERE = os.path.dirname(os.path.abspath(__file__))
FFMPEG = r"C:\Claud AI\reel-kit\bin\ffmpeg.exe"
OUT = os.path.join(HERE, "teamx-reel.mp4")
DUR = 44.0

NAVY = (9, 13, 28)
BLUE = (59, 130, 246)
VIOLET = (168, 85, 247)
TEAL = (20, 184, 166)
GOLD = (234, 190, 92)
GREEN = (34, 197, 94)
TEXT, MUTED = rk.TEXT, rk.MUTED
COLS = {"*": BLUE, "^": GOLD}

PEOPLE = [  # name, title, colour, angle on the table (degrees, 0 = right, -90 = top)
    ("Ahmed", "Chief", VIOLET, -90),
    ("Ashir", "Business development", (245, 158, 11), -162),
    ("Asar", "Facebook", (24, 119, 242), -18),
    ("Seher", "Instagram and TikTok", (221, 42, 123), 126),
    ("Kashif", "Knowledge and CRM", (22, 163, 74), 54),
]

INTRO = 3.2
SCENES = [  # key, duration, headline, subline
    ("cabinet", 6.8, "Meet the ^cabinet^", "Five AI members, one table, two companies"),
    ("ai", 9.0, "How the *AI* works", "Local models on our own GPU: plan, draft, check"),
    ("app", 6.0, "The cabinet ^at work^", "Live status for every member"),
    ("prospects", 5.5, "Ashir finds *new clients*", "Public job boards and Hacker News, notes you send"),
    ("approve", 5.0, "Nothing goes out ^without you^", "Ahmed checks every claim against our real work"),
    ("two", 4.0, "Two companies, *one team*", "Datix AI and XactGen AI, kept apart"),
]
TL, OUTRO = rk.build_timeline(INTRO, SCENES)


def asset(*p):
    return os.path.join(HERE, "assets", *p)


SCREENS = {k: Image.open(asset("screens", k + ".png")).convert("RGB") for k in ("home", "prospects", "approvals")}


def logo_tile(path, size, bg=(255, 255, 255), radius=0.24):
    im = Image.open(path).convert("RGBA")
    im.thumbnail((size, size), Image.LANCZOS)
    tile = Image.new("RGBA", (size, size), bg + (255,))
    tile.alpha_composite(im, ((size - im.width) // 2, (size - im.height) // 2))
    m = Image.new("L", (size, size), 0)
    ImageDraw.Draw(m).rounded_rectangle([0, 0, size - 1, size - 1], int(size * radius), fill=255)
    tile.putalpha(m)
    return tile


DATIX = logo_tile(asset("datix-logo.png"), 200, bg=(0, 0, 0))
XACT = logo_tile(asset("xactgen-mark.png"), 200)


def tx_logo(size):
    """The TeamX tile: blue to teal gradient with 'TX'."""
    g = np.linspace(0, 1, size)[None, :] * 0.6 + np.linspace(0, 1, size)[:, None] * 0.4
    c0, c1, c2 = np.array((30, 58, 138)), np.array(BLUE), np.array(TEAL)
    arr = np.where(g[..., None] < 0.6, c0 + (c1 - c0) * (g[..., None] / 0.6), c1 + (c2 - c1) * ((g[..., None] - 0.6) / 0.4))
    tile = Image.fromarray(arr.astype(np.uint8)).convert("RGBA")
    d = ImageDraw.Draw(tile)
    f = font("extrabold", int(size * 0.42))
    tw = d.textlength("TX", font=f)
    d.text(((size - tw) / 2, size * 0.5), "T", font=f, fill=(255, 255, 255), anchor="lm")
    d.text(((size - tw) / 2 + d.textlength("T", font=f), size * 0.5), "X", font=f, fill=(165, 243, 252), anchor="lm")
    m = Image.new("L", (size, size), 0)
    ImageDraw.Draw(m).rounded_rectangle([0, 0, size - 1, size - 1], int(size * 0.26), fill=255)
    tile.putalpha(m)
    return tile


TX = tx_logo(260)


# ---------------------------------------------------------------- background
def make_bg():
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    r = np.sqrt(((xx - W / 2) / W) ** 2 + ((yy - H * 0.52) / H) ** 2)
    base = np.array(NAVY, np.float32)[None, None, :] + (np.array((28, 40, 86), np.float32) - np.array(NAVY))[None, None, :] * np.clip(1 - r * 2.2, 0, 1)[..., None]
    rings = (np.sin(r * 140) > 0.96).astype(np.float32) * np.clip(1 - r * 1.6, 0, 1) * 10  # faint table-grain rings
    base += rings[..., None] * np.array((0.6, 0.7, 1.0))
    img = Image.fromarray(np.clip(base, 0, 255).astype(np.uint8)).convert("RGBA")
    dark = Image.new("RGBA", (W, H), (0, 0, 0, 255))
    dark.putalpha(rk.vignette())
    img.alpha_composite(dark)
    return img


BG = make_bg()
RNG = np.random.default_rng(3)
DUST = [(RNG.uniform(0, W), RNG.uniform(0, H), RNG.uniform(0.3, 1.0), RNG.uniform(6, 22)) for _ in range(60)]


def layer():
    L = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    return L, ImageDraw.Draw(L)


def draw_dust(frame, t):
    L, d = layer()
    for x, y, a, sp in DUST:
        yy = (y - t * sp) % H
        d.ellipse([x - 1.5, yy - 1.5, x + 1.5, yy + 1.5], fill=A((150, 170, 230), 0.25 * a))
    frame.alpha_composite(L)


# ---------------------------------------------------------------- text
def caption(frame, s, t):
    p = ramp(t, s["start"] + 0.05, s["start"] + 0.55) * (1 - ramp(t, s["end"] - 0.35, s["end"]))
    if p <= 0:
        return
    L, d = layer()
    y = 300 - 30 * (1 - ease_out(p))
    rich_text(d, (W / 2, y), s["h1"], font("extrabold", 66), COLS, alpha=round(255 * p))
    d.text((W / 2, y + 62), s["h2"], font=font("medium", 34), fill=A(MUTED, p), anchor="ms")
    lw = 160 * ease_out(ramp(t, s["start"] + 0.2, s["start"] + 0.9))
    d.rounded_rectangle([W / 2 - lw, y + 92, W / 2 + lw, y + 97], 3, fill=A(BLUE, p))
    frame.alpha_composite(L)


def dev_badge(frame, t):
    p = ramp(t, INTRO - 0.4, INTRO + 0.2) * (1 - ramp(t, OUTRO, OUTRO + 0.3))
    if p <= 0:
        return
    L, d = layer()
    blink = 0.55 + 0.45 * (0.5 + 0.5 * math.sin(t * 4))
    x1 = chip(d, (60, 92), "In development", font("semibold", 28), (253, 230, 138), (60, 45, 10), border=GOLD, alpha=p, pad=(46, 12))
    d.ellipse([78, 106, 92, 120], fill=A(GOLD, p * blink))
    L2, d2 = layer()
    L2.alpha_composite(TX.resize((70, 70), Image.LANCZOS), (W - 130, 82))
    L2.putalpha(L2.getchannel("A").point(lambda v: round(v * p)))
    frame.alpha_composite(L)
    frame.alpha_composite(L2)


# ---------------------------------------------------------------- cabinet table
TC = (W / 2, 1060)  # table centre
RX, RY = 290, 200


def seat_pos(ang, extra=1.0):
    a = math.radians(ang)
    return TC[0] + math.cos(a) * (RX + 95) * extra, TC[1] + math.sin(a) * (RY + 175) * extra


def draw_table(frame, t, p, speaking=None, center_logos=True):
    L, d = layer()
    cx, cy = TC
    sh = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(sh).ellipse([cx - RX - 10, cy - RY + 40, cx + RX + 10, cy + RY + 70], fill=(0, 0, 0, round(150 * p)))
    frame.alpha_composite(sh.filter(ImageFilter.GaussianBlur(30)))
    d.ellipse([cx - RX, cy - RY, cx + RX, cy + RY], fill=A((30, 44, 82), p), outline=A((70, 92, 150), p), width=4)
    d.ellipse([cx - RX + 26, cy - RY + 22, cx + RX - 26, cy + RY - 22], outline=A((60, 80, 130), 0.6 * p), width=2)
    glow = 0.25 + 0.15 * math.sin(t * 2)
    d.ellipse([cx - RX + 60, cy - RY + 40, cx + RX - 60, cy - 10], fill=A((80, 110, 190), 0.10 * p + glow * 0.05 * p))
    frame.alpha_composite(L)
    if center_logos:
        L2 = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        for i, tile in enumerate((DATIX, XACT)):
            tl = tile.resize((110, 110), Image.LANCZOS)
            L2.alpha_composite(tl, (round(cx - 125 + i * 140), round(cy - 75)))
        L2.putalpha(L2.getchannel("A").point(lambda v: round(v * p)))
        frame.alpha_composite(L2)
        L3, d3 = layer()
        d3.text((cx, cy + 80), "DATIX AI  ·  XACTGEN AI", font=font("semibold", 22), fill=A(MUTED, p), anchor="ms")
        frame.alpha_composite(L3)


def draw_seat(frame, i, t, p, speaking=False, label=True):
    if p <= 0:
        return
    name, title, col, ang = PEOPLE[i]
    x, y = seat_pos(ang)
    L, d = layer()
    r = 66 if i == 0 else 56
    r *= 0.6 + 0.4 * ease_out(p)
    if speaking:
        pr = r + 16 + 6 * math.sin(t * 9)
        d.ellipse([x - pr, y - pr, x + pr, y + pr], outline=A(GREEN, p), width=5)
        d.ellipse([x - pr - 14, y - pr - 14, x + pr + 14, y + pr + 14], outline=A(GREEN, 0.25 * p), width=3)
    d.ellipse([x - r, y - r + 8, x + r, y + r + 8], fill=A((0, 0, 0), 0.4 * p))
    d.ellipse([x - r, y - r, x + r, y + r], fill=A(col, p), outline=A(mix(col, (255, 255, 255), 0.4), p), width=3)
    d.text((x, y + 2), name[0], font=font("extrabold", int(r * 0.95)), fill=A((255, 255, 255), p), anchor="mm")
    if label:
        ty = y + r + 46
        fb, fs = font("bold", 34), font("medium", 24)
        bw = max(d.textlength(name, font=fb), d.textlength(title, font=fs)) + 44
        d.rounded_rectangle([x - bw / 2, ty - 36, x + bw / 2, ty + 42], 14, fill=A((17, 26, 46), 0.92 * p), outline=A((50, 66, 100), p), width=2)
        d.text((x, ty), name, font=fb, fill=A(TEXT, p), anchor="ms")
        d.text((x, ty + 30), title, font=fs, fill=A(MUTED, p), anchor="ms")
    frame.alpha_composite(L)


# ---------------------------------------------------------------- desktop window with an app screen
def window_shot(frame, img, t0, t1, t, crop_from, crop_to, y_center=1080, width=1000):
    """Show img in a window frame; crop animates from crop_from to crop_to (x0, y0, x1, y1 in image px)."""
    p_in = ease_out(ramp(t, t0, t0 + 0.6))
    p_out = 1 - ramp(t, t1 - 0.35, t1)
    p = p_in * p_out
    if p <= 0:
        return None
    z = ease(ramp(t, t0 + 0.8, t1 - 0.8))
    c = [a + (b - a) * z for a, b in zip(crop_from, crop_to)]
    aspect = (c[3] - c[1]) / (c[2] - c[0])
    ih = round(width * aspect)
    shot = img.crop(tuple(round(v) for v in c)).resize((width, ih), Image.LANCZOS).convert("RGBA")
    bar = 54
    x0 = (W - width) // 2
    y0 = round(y_center - (ih + bar) / 2 + 40 * (1 - p_in))
    L, d = layer()
    sh = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(sh).rounded_rectangle([x0 - 8, y0 + 20, x0 + width + 8, y0 + bar + ih + 40], 26, fill=(0, 0, 0, round(170 * p)))
    frame.alpha_composite(sh.filter(ImageFilter.GaussianBlur(24)))
    d.rounded_rectangle([x0, y0, x0 + width, y0 + bar + ih], 22, fill=A((20, 28, 48), p), outline=A((60, 78, 120), p), width=2)
    for k, cc in enumerate(((239, 68, 68), (245, 158, 11), (34, 197, 94))):
        d.ellipse([x0 + 24 + k * 30, y0 + 19, x0 + 40 + k * 30, y0 + 35], fill=A(cc, p))
    d.text((x0 + width / 2, y0 + 28), "TeamX", font=font("semibold", 24), fill=A(MUTED, p), anchor="mm")
    frame.alpha_composite(L)
    m = Image.new("L", (width, ih), 0)
    ImageDraw.Draw(m).rounded_rectangle([0, -30, width - 1, ih - 1], 20, fill=round(255 * p))
    shot.putalpha(m)
    frame.alpha_composite(shot, (x0, y0 + bar))
    return (x0, y0 + bar, width, ih, c)


def to_screen(box, pt):
    """Map an image pixel to the frame, given window_shot's return value."""
    x0, y0, w, h, c = box
    return x0 + (pt[0] - c[0]) / (c[2] - c[0]) * w, y0 + (pt[1] - c[1]) / (c[3] - c[1]) * h


# ---------------------------------------------------------------- scenes
def scene_intro(frame, t):
    p = ease_out(ramp(t, 0.2, 1.1))
    L = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    s = round(260 * (0.7 + 0.3 * p))
    tile = TX.resize((s, s), Image.LANCZOS)
    tile.putalpha(tile.getchannel("A").point(lambda v: round(v * p)))
    glow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(glow).ellipse([W / 2 - 260, 760 - 260, W / 2 + 260, 760 + 260], fill=A(BLUE, 0.35 * p))
    frame.alpha_composite(glow.filter(ImageFilter.GaussianBlur(80)))
    L.alpha_composite(tile, (round(W / 2 - s / 2), round(760 - s / 2)))
    frame.alpha_composite(L)
    # scan line sweep
    sp = ramp(t, 0.9, 1.8)
    if 0 < sp < 1:
        L2, d2 = layer()
        yy = 600 + 320 * sp
        d2.rectangle([W / 2 - 220, yy - 2, W / 2 + 220, yy + 2], fill=A((165, 243, 252), 0.8 * (1 - sp)))
        frame.alpha_composite(L2)
    L3, d3 = layer()
    q = ease_out(ramp(t, 1.1, 1.9))
    d3.text((W / 2, 1020), "T E A M X", font=font("bold", 86), fill=A(TEXT, q), anchor="ms")
    q2 = ease_out(ramp(t, 1.6, 2.4))
    d3.text((W / 2, 1090), "Your AI growth cabinet", font=font("medium", 40), fill=A((165, 243, 252), q2), anchor="ms")
    q3 = ramp(t, 2.0, 2.6) * (1 - ramp(t, 2.9, 3.2))
    d3.text((W / 2, 1160), "for Datix AI and XactGen AI", font=font("medium", 32), fill=A(MUTED, q3), anchor="ms")
    frame.alpha_composite(L3)


def scene_cabinet(frame, s, t):
    lt = t - s["start"]
    p = ease_out(ramp(lt, 0.0, 0.8)) * (1 - ramp(t, s["end"] - 0.4, s["end"]))
    draw_table(frame, t, p)
    for i in range(5):
        sp = ease_out(ramp(lt, 0.7 + i * 0.75, 1.3 + i * 0.75)) * (1 - ramp(t, s["end"] - 0.4, s["end"]))
        draw_seat(frame, i, t, sp, speaking=(0.7 + i * 0.75 <= lt < 1.6 + i * 0.75))


AI_STEPS = [  # who speaks, label, body, start (s into scene)
    (None, "INPUT", "Facebook comment: \"Can you build a chatbot for our clinic website?\"", 0.3),
    (0, "AHMED PLANS", "Asar: reply to the comment.  Kashif: add the lead.", 1.6),
    (2, "ASAR DRAFTS", "Yes! We build chatbots that answer from your own documents. What should it handle first?", 3.0),
    (None, "RULES IN CODE", None, 5.0),
    (0, "AHMED REVIEWS", "Facts match our real projects. Ready for you.", 6.3),
]


def scene_ai(frame, s, t):
    lt = t - s["start"]
    fade = 1 - ramp(t, s["end"] - 0.4, s["end"])
    L, d = layer()
    x0, x1 = 90, W - 90
    y = 470
    for k, (who, label, body, st) in enumerate(AI_STEPS):
        p = ease_out(ramp(lt, st, st + 0.5)) * fade
        if p <= 0:
            y += 230
            continue
        hgt = 196
        yy = y + 30 * (1 - p)
        active = st <= lt < (AI_STEPS[k + 1][3] if k + 1 < len(AI_STEPS) else 99)
        col = PEOPLE[who][2] if who is not None else (BLUE if k == 0 else GOLD)
        d.rounded_rectangle([x0, yy, x1, yy + hgt], 24, fill=A((17, 26, 46), 0.94 * p), outline=A(col if active else (50, 66, 100), p), width=3 if active else 2)
        if who is not None:
            d.ellipse([x0 + 28, yy + 28, x0 + 92, yy + 92], fill=A(col, p))
            d.text((x0 + 60, yy + 61), PEOPLE[who][0][0], font=font("extrabold", 36), fill=A((255, 255, 255), p), anchor="mm")
        else:
            d.rounded_rectangle([x0 + 28, yy + 28, x0 + 92, yy + 92], 16, fill=A(col, p))
            d.text((x0 + 60, yy + 61), "IN" if k == 0 else "✓", font=font("extrabold", 30), fill=A((255, 255, 255), p), anchor="mm")
        d.text((x0 + 118, yy + 52), label, font=font("bold", 26), fill=A(col, p), anchor="ls")
        if body:
            txt = body
            if k == 2:  # typing effect
                n = int(len(body) * ramp(lt, st + 0.4, st + 1.8))
                txt = body[:n] + ("|" if n < len(body) and int(lt * 6) % 2 == 0 else "")
            lines, cur = [], ""
            for w_ in txt.split(" "):
                if d.textlength(cur + " " + w_, font=font("medium", 31)) > x1 - x0 - 150:
                    lines.append(cur)
                    cur = w_
                else:
                    cur = (cur + " " + w_).strip()
            lines.append(cur)
            for j, ln in enumerate(lines[:3]):
                d.text((x0 + 118, yy + 96 + j * 40), ln, font=font("medium", 31), fill=A(TEXT, p), anchor="ls")
        else:
            cx = x0 + 118
            for j, rule in enumerate(("No prices", "No long dashes", "No contact details", "Real projects only")):
                q = ease_out(ramp(lt, st + 0.25 + j * 0.25, st + 0.5 + j * 0.25)) * fade
                if q > 0:
                    cx = chip(d, (cx if j != 2 else x0 + 118, yy + 78 if j < 2 else yy + 132), "✓ " + rule, font("semibold", 26), (187, 247, 208), (14, 60, 35), border=GREEN, alpha=q, pad=(18, 9)) + 14
                    if j == 1:
                        cx = x0 + 118
        y += 230
        if k < len(AI_STEPS) - 1:
            q = ease_out(ramp(lt, AI_STEPS[k + 1][3] - 0.2, AI_STEPS[k + 1][3] + 0.2)) * fade
            d.line([(W / 2, y - 34), (W / 2, y - 4)], fill=A((90, 110, 160), q), width=3)
    # result
    rp = ease_out(ramp(lt, 7.4, 8.0)) * fade
    if rp > 0:
        pulse = 0.5 + 0.5 * math.sin(lt * 6)
        d.rounded_rectangle([W / 2 - 300, 1650, W / 2 + 300, 1740], 45, fill=A(GREEN, rp), outline=A((187, 247, 208), rp * pulse), width=4)
        d.text((W / 2, 1696), "Waiting for your approval", font=font("bold", 36), fill=A((6, 38, 15), rp), anchor="mm")
    frame.alpha_composite(L)
    gp = ramp(lt, 0.2, 0.9) * fade
    if gp > 0:
        L2, d2 = layer()
        d2.text((W / 2, 1810), "All of this runs on local models, on our own PC", font=font("medium", 28), fill=A(MUTED, gp), anchor="ms")
        frame.alpha_composite(L2)


def scene_app(frame, s, t):
    img = SCREENS["app" if False else "home"]
    iw, ih = img.size
    full = (0, 0, iw, iw * 0.7)
    zoom = (250, 300, 250 + 720, 300 + 720 * 0.7)  # the cabinet table area
    box = window_shot(frame, img, s["start"], s["end"], t, full, zoom, y_center=1060)
    if box is None:
        return
    lt = t - s["start"]
    # pulse ring on Ashir's seat (he is "working" in this beat)
    q = ramp(lt, 3.6, 4.2) * (1 - ramp(t, s["end"] - 0.4, s["end"]))
    if q > 0:
        L, d = layer()
        x, y = to_screen(box, (318, 498))  # Ashir's seat in home.png
        rr = 70 + 8 * math.sin(lt * 8)
        d.ellipse([x - rr, y - rr, x + rr, y + rr], outline=A(GREEN, q), width=6)
        frame.alpha_composite(L)


def scene_prospects(frame, s, t):
    img = SCREENS["prospects"]
    iw, ih = img.size
    box = window_shot(frame, img, s["start"], s["end"], t, (0, 0, iw, iw * 0.7), (190, 140, 190 + 640, 140 + 640 * 0.7), y_center=1060)
    if box is None:
        return
    lt = t - s["start"]
    q = ease_out(ramp(lt, 2.6, 3.2)) * (1 - ramp(t, s["end"] - 0.4, s["end"]))
    if q > 0:
        L, d = layer()
        chip(d, (W / 2, 1560), "Fit score + brief + a note you send", font("semibold", 30), (254, 243, 199), (60, 45, 10), border=GOLD, alpha=q, pad=(26, 14), anchor_center=True)
        frame.alpha_composite(L)


def scene_approve(frame, s, t):
    img = SCREENS["approvals"]
    iw, ih = img.size
    box = window_shot(frame, img, s["start"], s["end"], t, (0, 0, iw, iw * 0.7), (190, 140, 190 + 600, 140 + 600 * 0.7), y_center=1060)
    if box is None:
        return
    lt = t - s["start"]
    q = ease_out(ramp(lt, 2.8, 3.3)) * (1 - ramp(t, s["end"] - 0.4, s["end"]))
    if q > 0:
        flash = Image.new("RGBA", (W, H), A(GREEN, 0.12 * q * (1 - ramp(lt, 3.3, 4.2))))
        frame.alpha_composite(flash)
        L, d = layer()
        cx, cy = W / 2, 1600
        d.ellipse([cx - 60, cy - 60, cx + 60, cy + 60], fill=A(GREEN, q))
        d.line([(cx - 26, cy + 2), (cx - 6, cy + 22), (cx + 30, cy - 20)], fill=A((6, 38, 15), q), width=12, joint="curve")
        d.text((cx, cy + 110), "Approved by you", font=font("bold", 36), fill=A(TEXT, q), anchor="ms")
        frame.alpha_composite(L)


def scene_two(frame, s, t):
    lt = t - s["start"]
    fade = 1 - ramp(t, s["end"] - 0.35, s["end"])
    L = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    flip = ease(ramp(lt, 0.4, 1.4))
    for i, (tile, name, col) in enumerate(((DATIX, "Datix AI", BLUE), (XACT, "XactGen AI", TEAL))):
        p = ease_out(ramp(lt, 0.1 + i * 0.3, 0.7 + i * 0.3)) * fade
        if p <= 0:
            continue
        x = W / 2 + (-210 if i == 0 else 210) * flip
        sz = 220
        tl = tile.resize((sz, sz), Image.LANCZOS)
        tl.putalpha(tl.getchannel("A").point(lambda v: round(v * p)))
        L.alpha_composite(tl, (round(x - sz / 2), 700))
        d = ImageDraw.Draw(L)
        d.text((x, 990), name, font=font("bold", 44), fill=A(TEXT, p), anchor="ms")
    frame.alpha_composite(L)
    L2, d2 = layer()
    pills = ["Local models", "Official APIs only", "You approve", "Truth check", "Leads never shared twice"]
    y = 1140
    for j, pl in enumerate(pills):
        q = ease_out(ramp(lt, 1.2 + j * 0.25, 1.6 + j * 0.25)) * fade
        if q > 0:
            chip(d2, (W / 2, y + j * 92), pl, font("semibold", 34), TEXT, (22, 32, 58), border=(70, 92, 150), alpha=q, pad=(30, 16), anchor_center=True)
    frame.alpha_composite(L2)


def scene_outro(frame, t):
    lt = t - OUTRO
    p = ease_out(ramp(lt, 0.0, 0.7))
    L = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    tile = TX.resize((180, 180), Image.LANCZOS)
    tile.putalpha(tile.getchannel("A").point(lambda v: round(v * p)))
    L.alpha_composite(tile, (W // 2 - 90, 470))
    d = ImageDraw.Draw(L)
    d.text((W / 2, 760), "TeamX", font=font("extrabold", 92), fill=A(TEXT, p), anchor="ms")
    d.text((W / 2, 825), "Your AI growth cabinet", font=font("medium", 38), fill=A((165, 243, 252), p), anchor="ms")
    q = ease_out(ramp(lt, 0.5, 1.1))
    chip(d, (W / 2, 880), "Coming soon", font("bold", 34), (253, 230, 138), (60, 45, 10), border=GOLD, alpha=q, pad=(34, 14), anchor_center=True)
    frame.alpha_composite(L)
    L2, d2 = layer()
    rk.datix_credit(L2, d2, 1180, ease_out(ramp(lt, 1.0, 1.8)), BLUE, (60, 78, 120))
    frame.alpha_composite(L2)


RENDER = {"cabinet": scene_cabinet, "ai": scene_ai, "app": scene_app, "prospects": scene_prospects, "approve": scene_approve, "two": scene_two}


def render(t):
    frame = BG.copy()
    draw_dust(frame, t)
    if t < INTRO:
        scene_intro(frame, t)
    elif t >= OUTRO:
        scene_outro(frame, t)
    else:
        _, s = rk.scene_at(TL, t)
        if s:
            RENDER[s["key"]](frame, s, t)
            caption(frame, s, t)
    dev_badge(frame, t)
    return frame.convert("RGB")


# ---------------------------------------------------------------- sound
def synth(path):
    m = rk.Mixer(DUR, seed=11)
    sr = rk.SR
    m.pad([(110.0, 0.5), (164.8, 0.35), (220.0, 0.3), (277.2, 0.18), (329.6, 0.12)], gain=0.10, wobble=11)
    beat = 60 / 92
    for k in range(int((OUTRO - INTRO) / beat)):
        tb = INTRO + k * beat
        kt = np.arange(int(0.25 * sr)) / sr
        m.add(np.sin(2 * math.pi * (50 + 70 * np.exp(-kt * 30)) * kt) * np.exp(-kt * 14), tb, 0.45)
        if k % 2:
            m.add(m.noise(0.05) * np.exp(-np.arange(int(0.05 * sr)) / sr * 90), tb + beat / 2, 0.06)

    def gavel(at, g=1.0):
        m.add(m.relay(), at, 0.9 * g)
        m.add(m.boom(), at, 0.5 * g)

    gavel(0.9)
    m.add(m.riser(0.9), INTRO - 0.9, 0.5)
    for s in TL:
        m.add(m.riser(0.5), s["start"] - 0.5, 0.25)
        m.add(m.click(1400), s["start"], 0.5)
    sc = TL[0]
    gavel(sc["start"] + 0.2, 0.8)
    for i in range(5):  # one chime per seat, rising
        m.add(m.bell(523.3 * (2 ** (i * 2 / 12))), sc["start"] - sc["start"] + sc["start"] + 0.7 + i * 0.75, 0.22)
    ai = TL[1]
    for k, st in enumerate((0.3, 1.6, 3.0, 5.0, 6.3)):
        m.add(m.tone(880 if k else 660, 0.4, 9), ai["start"] + st, 0.25)
    for j in range(36):  # typing while Asar drafts
        m.add(m.click(2200 + (j % 5) * 180), ai["start"] + 3.4 + j * 0.04, 0.18)
    for j in range(4):  # rule ticks
        m.add(m.tone(1320 + j * 110, 0.25, 14), ai["start"] + 5.25 + j * 0.25, 0.25)
    for j, f in enumerate((523.3, 659.3, 784.0, 1046.5)):  # waiting for approval arpeggio
        m.add(m.tone(f, 0.6, 5), ai["start"] + 7.4 + j * 0.09, 0.22)
    ap = TL[4]
    for j, f in enumerate((587.3, 740.0, 880.0, 1174.7)):
        m.add(m.tone(f, 0.8, 4), ap["start"] + 2.8 + j * 0.08, 0.3)
    m.add(m.riser(1.2), OUTRO - 1.2, 0.5)
    gavel(OUTRO, 1.0)
    m.add(m.bell(1046.5), OUTRO + 1.0, 0.2)
    m.write(path)


def main():
    if "--preview" in sys.argv:
        pdir = os.path.join(HERE, "work", "preview")
        os.makedirs(pdir, exist_ok=True)
        ts = [float(x) for x in sys.argv[sys.argv.index("--preview") + 1:]] or [2, 6, 13, 21, 27, 33, 37, 42]
        frames = [render(x) for x in ts]
        sheet = Image.new("RGB", (len(frames) * 270, 480), (0, 0, 0))
        for i, f in enumerate(frames):
            sheet.paste(f.resize((270, 480), Image.LANCZOS), (i * 270, 0))
            f.save(os.path.join(pdir, f"t{ts[i]:05.1f}.jpg"), quality=88)
        sheet.save(os.path.join(pdir, "sheet.jpg"), quality=88)
        print("preview ->", pdir)
        return
    os.makedirs(os.path.join(HERE, "work"), exist_ok=True)
    wav = os.path.join(HERE, "work", "teamx.wav")
    synth(wav)
    cmd = [FFMPEG, "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
           "-i", wav, "-c:v", "libx264", "-preset", "slow", "-crf", "18", "-pix_fmt", "yuv420p", "-profile:v", "high",
           "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", "-shortest", OUT]
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stderr=subprocess.DEVNULL)
    total = int(DUR * FPS)
    for i in range(total):
        proc.stdin.write(render(i / FPS).tobytes())
        if i % 150 == 0:
            print(f"frame {i}/{total}", flush=True)
    proc.stdin.close()
    proc.wait()
    print("wrote", OUT)


if __name__ == "__main__":
    main()
