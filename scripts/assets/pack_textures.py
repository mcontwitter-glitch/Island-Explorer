
# Packs Poly Haven CC0 PBR maps into web textures.
# Terrain layers -> <layer>_col.webp (albedo RGB) + <layer>_nrm.webp (normal X, normal Y, height)
# Prop/structure materials -> <name>_diff.webp, <name>_nor.webp, <name>_arm.webp
import os, sys
from PIL import Image
import numpy as np
RAW = 'reference/ph/raw/tex/'
OUT = 'public/assets/tex/'
os.makedirs(OUT, exist_ok=True)
TERRAIN = ['sand', 'wetsand', 'grass', 'rock', 'moss', 'snow', 'volcanic', 'sandstone', 'forest']
PROPS = ['planks', 'walls', 'thatch', 'bark', 'palmbark', 'roughwood', 'coral']
S = 1024
def im(n, mode='RGB'): return Image.open(RAW + n).convert(mode).resize((S, S), Image.LANCZOS)
for l in TERRAIN:
    im(l + '_diff.jpg').save(OUT + l + '_col.webp', quality=86, method=6)
    nor = np.asarray(im(l + '_nor.jpg')).copy()
    disp = np.asarray(im(l + '_disp.jpg' if os.path.exists(RAW + l + '_disp.jpg') else l + '_disp.png', 'L'))
    d = disp.astype(np.float32); d = (d - d.min()) / max(1, d.max() - d.min()) * 255
    nor[..., 2] = d.astype(np.uint8)
    Image.fromarray(nor).save(OUT + l + '_nrm.webp', quality=90, method=6)
for p in PROPS:
    im(p + '_diff.jpg').save(OUT + p + '_diff.webp', quality=86, method=6)
    im(p + '_nor.jpg').save(OUT + p + '_nor.webp', quality=90, method=6)
    im(p + '_arm.jpg').save(OUT + p + '_arm.webp', quality=86, method=6)
print('ok', sum(os.path.getsize(OUT + f) for f in os.listdir(OUT)) // 1024, 'KB')
