# The sky behind everything that is not in 3D: a dark, quiet stretch of the Milky Way.
#   python tools/space-art/night.py
from PIL import Image, ImageEnhance, ImageChops
import random
S = 1300
milky = Image.open('public/space/milkyway.webp').convert('RGB')
# Off to one side of the bright middle, and slanting.
piece = milky.crop((380, 0, 1980, 1024)).resize((2500, 1600), Image.LANCZOS).rotate(38, Image.BICUBIC, expand=True)
cx, cy = piece.width // 2, piece.height // 2
sky = piece.crop((cx - S // 2, cy - S // 2, cx + S // 2, cy + S // 2))
sky = ImageEnhance.Color(sky).enhance(0.8)
sky = ImageEnhance.Contrast(sky).enhance(1.25)
r, g, b = sky.split()
sky = Image.merge('RGB', (r.point(lambda v: v * 0.33), g.point(lambda v: v * 0.35), b.point(lambda v: v * 0.5)))
sky = ImageChops.add(sky, Image.new('RGB', sky.size, (4, 5, 13)))
# Its own stars, sharp ones, because the stretched ones have gone soft.
random.seed(4)
px = sky.load()
for n in range(1500):
    x, y, v = random.randrange(1, S - 1), random.randrange(1, S - 1), random.random() ** 5
    c = tuple(int((60 + 195 * v) * k) for k in random.choice([(1, 1, 1), (1, .9, .78), (.8, .88, 1)]))
    px[x, y] = tuple(max(a, q) for a, q in zip(px[x, y], c))
    if v > 0.3:
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            px[x + dx, y + dy] = tuple(max(a, int(q * 0.45)) for a, q in zip(px[x + dx, y + dy], c))
sky.save('public/space/night.webp', quality=72, method=6)
