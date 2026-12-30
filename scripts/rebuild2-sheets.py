# Contact sheets for the polish pass: python3 scripts/rebuild2-sheets.py  (reads preview/rebuild2/*.png + the old before shots)
from PIL import Image, ImageDraw, ImageFont
D, OLD = 'preview/rebuild2', 'preview/rebuild'
W, H, PAD, CAP, TOP = 640, 360, 6, 26, 30
font = ImageFont.load_default(size=16); tfont = ImageFont.load_default(size=18)
def sheet(title, cells, cols, out):
    rows = (len(cells) + cols - 1) // cols
    im = Image.new('RGB', (cols * (W + PAD) + PAD, TOP + rows * (H + CAP + PAD) + PAD), (18, 22, 28))
    d = ImageDraw.Draw(im); d.text((PAD + 2, 6), title, fill=(255, 214, 140), font=tfont)
    for i, (path, cap) in enumerate(cells):
        x, y = PAD + (i % cols) * (W + PAD), TOP + (i // cols) * (H + CAP + PAD)
        im.paste(Image.open(path).convert('RGB').resize((W, H)), (x, y))
        d.text((x + 4, y + H + 4), cap, fill=(240, 240, 240), font=font)
    im.save(out); print(out, im.size)
sheet('Log cabin: before / after (polish pass)', [(OLD + '/before-cabin.png', 'BEFORE: old cabin (live version)'), (D + '/cabin.png', 'AFTER: masonry chimney, varied shakes, natural grass'),
      (OLD + '/before-cabin2.png', 'BEFORE: back'), (D + '/cabin2.png', 'AFTER: back (stone footing into the slope)')], 2, D + '/cabin-before-after.png')
sheet('Structures (scatter vegetation hidden on the close-ups)', [(D + '/structT.png', 'Treehouse: trunk through the hut into a full crown'), (D + '/structB.png', 'Dock: solid piles with a wet band'),
      (D + '/boat.png', 'Sail boat riding at its draft')], 3, D + '/structures-sheet.png')
sheet('Per-island theme lighting (clear weather)', [(D + '/cabin.png', 'Home: clean tropical morning'), (D + '/isle2.png', 'Mountain: golden alpine afternoon'), (D + '/isle3.png', 'Frozen: pale overcast winter'),
      (D + '/isle5.png', 'Lava: smoky ember dusk'), (D + '/isle6.png', 'Diamond: crisp cool jewel light')], 3, D + '/theme-lighting-sheet.png')
