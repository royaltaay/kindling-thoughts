# Draws the Mac app icon (desktop/icon.png, 1024px): the dot flame on the dark ground, inside the rounded
# square macOS icons sit in (824px of 1024, so it matches its neighbours in the Dock). Needs Pillow.
import re, sys
from pathlib import Path
from PIL import Image, ImageDraw
here = Path(__file__).parent
html = (here.parent / 'index.html').read_text()
mark = re.search(r'<svg class="hero-mark".*?</svg>', html, re.S).group(0)
ink, accent = [re.findall(r'cx="([\d.]+)" cy="([\d.]+)"', g) for g in re.findall(r'<g fill=[^>]+>(.*?)</g>', mark, re.S)]
S, K = 1024, 4                                   # drawn 4x and scaled down, for smooth edges
im = Image.new('RGBA', (S * K, S * K), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
box, r = 824 * K, 185 * K; o = (S * K - box) // 2
d.rounded_rectangle([o, o, o + box, o + box], radius=r, fill=(14, 16, 19, 255))
scale = box * 0.80 / 48; off = o + box * 0.10    # the flame's 48-unit grid, with the same margin as the web icon
for dots, colour in ((ink, (230, 232, 236, 255)), (accent, (255, 74, 90, 255))):
    for x, y in dots:
        cx, cy, rr = off + float(x) * scale, off + float(y) * scale, 1.76 * scale
        d.ellipse([cx - rr, cy - rr, cx + rr, cy + rr], fill=colour)
im.resize((S, S), Image.LANCZOS).save(here / 'icon.png')
