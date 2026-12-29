# Builds the labelled before/after pairs for the storm rebuild: python3 scripts/storm-pairs.py
from PIL import Image, ImageDraw, ImageFont
import os
D = 'preview/storm/'; OUT = D + 'final/'; os.makedirs(OUT, exist_ok=True)
PAIRS = [
  ('1-models', 'Layer 1: detailed scanned models', 'f-L0-fire', 'f-L1-fire'),
  ('2-materials', 'Layer 2: roughness + normal maps on every surface', 'f-L1-fire', 'f-L2-fire'),
  ('3-storm-sky', 'Layer 3: moving storm sky lighting the scene', 'f-L2-sea', 'f-L3-sea'),
  ('4-water', 'Layer 4: layered waves, sky reflections, depth colour, crest foam', 'f-L3-sea', 'f-L4-sea'),
  ('5-campfire', 'Layer 5: one warm campfire light', 'f-L4-fire', 'f-L5-fire'),
  ('6-rain-mist-grade', 'Layer 6: rain, splashes, wet look, mist, bloom, colour grade', 'f-L5-fire', 'f-L6-fire'),
  ('7-overall', 'Overall: starting view, original vs all six layers', 'chk-L0-start', 'f-L6-start'),
]
try:
  F = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 22); f2 = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 18)
except Exception:
  F = f2 = ImageFont.load_default()
for key, title, a, b in PAIRS:
  if not (os.path.exists(D + a + '.png') and os.path.exists(D + b + '.png')): print('missing', key); continue
  A = Image.open(D + a + '.png').convert('RGB'); B = Image.open(D + b + '.png').convert('RGB').resize(A.size)
  w, h = A.size; pad = 8; top = 40
  im = Image.new('RGB', (w * 2 + pad * 3, h + top + pad), (20, 22, 26)); d = ImageDraw.Draw(im)
  d.text((pad, 8), title, font=F, fill=(240, 240, 240))
  im.paste(A, (pad, top)); im.paste(B, (w + pad * 2, top))
  for x, lab in ((pad, 'BEFORE'), (w + pad * 2, 'AFTER')):
    d.rectangle([x + 6, top + 6, x + 100, top + 32], fill=(0, 0, 0)); d.text((x + 12, top + 8), lab, font=f2, fill=(255, 220, 120))
  im.save(OUT + key + '.png'); print('ok', key)
