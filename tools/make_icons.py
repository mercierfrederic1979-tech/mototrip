from PIL import Image, ImageDraw
import os

OUT = os.path.join(os.path.dirname(__file__), '..', 'assets', 'icons')
os.makedirs(OUT, exist_ok=True)
S = 4  # supersampling

def curve_x(t, w):
    return w * 0.5 + w * 0.22 * (1 - t) * (2 * t - 1) * 2

def make(size, maskable=False):
    w = size * S
    img = Image.new('RGBA', (w, w), (16, 16, 20, 255))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([0, 0, w - 1, w - 1], radius=w * (0.22 if maskable else 0.2), fill=(16, 16, 20, 255))
    pad = w * 0.12 if maskable else w * 0.14
    top, bot = pad, w - pad
    pts = [(curve_x(t, w), bot + (top - bot) * t) for t in [i / 40 for i in range(41)]]
    d.line(pts, fill=(255, 122, 0, 255), width=int(w * 0.085), joint='curve')
    for i in range(0, 40, 2):
        d.line([pts[i], pts[i + 1]], fill=(255, 255, 255, 230), width=int(w * 0.022))
    x0, y0 = pts[0]
    r = w * 0.055
    d.ellipse([x0 - r, y0 - r * 2, x0 + r, y0], fill=(87, 215, 87, 255), outline=(16, 16, 20, 255), width=int(w * 0.012))
    xa, ya = pts[-1]
    cell = w * 0.045
    for i in range(2):
        for j in range(2):
            c = (255, 255, 255, 255) if (i + j) % 2 == 0 else (16, 16, 20, 255)
            d.rectangle([xa - cell + i * cell, ya, xa - cell + i * cell + cell, ya + cell], fill=c)
    return img.resize((size, size), Image.LANCZOS)

for name, size in [('icon-192.png', 192), ('icon-512.png', 512), ('favicon-32.png', 32)]:
    make(size).save(os.path.join(OUT, name))
make(512, maskable=True).save(os.path.join(OUT, 'icon-maskable-512.png'))
print('icons OK:', sorted(os.listdir(OUT)))
