import sys
pre = sys.argv[1] if len(sys.argv) > 1 else 'v5'
from PIL import Image, ImageDraw
names = ['mountain','frozen','desert','slime','lava','diamond']
W, H = 640, 360
sheet = Image.new('RGB', (W*3+16, H*2+12), (20, 24, 30))
d = ImageDraw.Draw(sheet)
for i, n in enumerate(names):
    im = Image.open(f'preview/{pre}-theme-{n}.png').convert('RGB').resize((W, H))
    x, y = 4 + (i % 3) * (W + 4), 4 + (i // 3) * (H + 4)
    sheet.paste(im, (x, y))
    d.rectangle([x, y, x + 150, y + 26], fill=(0, 0, 0))
    d.text((x + 8, y + 7), n.capitalize() + ' theme', fill=(255, 255, 255))
sheet.save(f'preview/{pre}-themes-sheet.png')
