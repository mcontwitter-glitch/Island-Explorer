# Derives game-ready PBR maps for BIGFOOT#0077's King Lil Foot from the original 2048 baked texture
# (no repainting: the base colour is the original, only gutter-dilated, de-hazed and sharpened).
#   base.png  - base colour, UV gutters dilated (no dark seams at mip levels), unsharp-masked, slight contrast
#   mr.png    - R = fur mask (used to tint residents), G = roughness, B = metalness (glTF metallicRoughness)
#   nrm.png   - tangent-space detail normal map from the albedo's high frequencies (fur strands, denim weave)
#   emi.png   - original emissive (mint eyes), dilated
# python3 make_maps.py <base.jpg> <emissive.jpg> <pos.npy> <objnormal.npy> <outdir>
import sys, numpy as np
from PIL import Image, ImageFilter
bp, ep, pp, np_, out = sys.argv[1:6]
base = np.asarray(Image.open(bp).convert('RGB')).astype(np.float32) / 255
emi = np.asarray(Image.open(ep).convert('RGB')).astype(np.float32) / 255
pos = np.load(pp).astype(np.float32)
onrm = np.load(np_).astype(np.float32) * 2 - 1
H, W, _ = base.shape
cov = (pos.sum(-1) > 1e-3) | (base.max(-1) > 0.06)

def dilate(img, mask, it=40):
    img = img.copy(); m = mask.astype(np.float32)
    for _ in range(it):
        acc = np.zeros_like(img); cnt = np.zeros(m.shape, np.float32)
        for dy, dx in ((1,0),(-1,0),(0,1),(0,-1),(1,1),(-1,-1),(1,-1),(-1,1)):
            acc += np.roll(img * m[..., None], (dy, dx), (0, 1)); cnt += np.roll(m, (dy, dx), (0, 1))
        new = (m == 0) & (cnt > 0)
        if not new.any(): break
        img[new] = acc[new] / cnt[new][:, None]; m = np.where(new, 1.0, m)
    return img

# ---- classification (object-space position + colour)
mx = base.max(-1); mn = base.min(-1); sat = (mx - mn) / np.maximum(mx, 1e-4)
r, g, b = base[..., 0], base[..., 1], base[..., 2]
hue = np.zeros_like(mx); d = np.maximum(mx - mn, 1e-4)
hue = np.where(mx == r, ((g - b) / d) % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) * 60
z = pos[..., 2]; x = pos[..., 0]
warm = (hue > 20) & (hue < 62) & (sat > 0.35) & (mx > 0.22)
# crown: gold above the brow, on the outer ring of the head (head-top fur inside the ring faces up and stays fur)
P = pos * np.array([1.031, 0.759, 1.45], np.float32)
top = warm & (P[..., 2] > 1.22)
cx, cy = np.median(P[top][:, 0]), np.median(P[top][:, 1])
rad = np.hypot(P[..., 0] - cx, P[..., 1] - cy)
crown = top & (rad > 0.13) & ~((onrm[..., 2] > 0.8) & (rad < 0.2))
silver = (sat < 0.16) & (mx > 0.48) & (z > 0.50) & (z < 0.74)
blue = (hue > 190) & (hue < 235) & (sat > 0.18)
mint = (emi.max(-1) > 0.2) | ((hue > 140) & (hue < 175) & (sat > 0.35) & (mx > 0.45))
pink = ((hue > 300) | (hue < 12)) & (sat > 0.3) & (mx > 0.45) & (r > b)
ruby = ((hue > 340) | (hue < 12)) & (sat > 0.55) & (mx < 0.75) & (z > 0.78)
dark = (mx < 0.38) & (sat < 0.25)
fur = warm & ~crown
def soft(m, r=1.2):
    return np.asarray(Image.fromarray((m * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r))).astype(np.float32) / 255
rough = np.full((H, W), 0.82, np.float32); metal = np.zeros((H, W), np.float32)
def put(mask, ro, me):
    global rough, metal
    s = soft(mask.astype(np.float32)); rough = rough * (1 - s) + ro * s; metal = metal * (1 - s) + me * s
put(dark, 0.62, 0.0); put(blue, 0.9, 0.0); put(pink, 0.32, 0.0); put(crown, 0.26, 1.0); put(silver, 0.22, 1.0)
put(ruby, 0.12, 0.0); put(mint, 0.06, 0.0)
furm = soft(fur.astype(np.float32), 1.0)
for nm, m in (('fur', fur), ('crown', crown), ('silver', silver), ('blue', blue), ('mint', mint), ('pink', pink), ('dark', dark)):
    print(nm, round(float(m[cov].mean()) * 100, 2), '%')

# ---- base colour: dilate gutters, de-haze (gentle contrast around mid-grey), unsharp mask
bc = dilate(base, cov)
lum = bc @ np.array([0.2126, 0.7152, 0.0722], np.float32)
bc = np.clip((bc - 0.5) * 1.06 + 0.5, 0, 1)
bc = np.clip(lum[..., None] + (bc - lum[..., None]) * 1.08, 0, 1)
im = Image.fromarray((bc * 255 + 0.5).astype(np.uint8)).filter(ImageFilter.UnsharpMask(radius=1.6, percent=70, threshold=1))
im.save(out + '/base.png')

# ---- detail normal map: high-pass luminance as height
L = np.asarray(im.convert('L')).astype(np.float32) / 255
blur = np.asarray(Image.fromarray((L * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(3))).astype(np.float32) / 255
hgt = L - blur
k = np.full((H, W), 2.2, np.float32)
k = k * (1 - soft(crown | silver)) + 0.5 * soft(crown | silver)
k = k * (1 - soft(mint | pink | ruby)) + 0.1 * soft(mint | pink | ruby)
k = k * (1 - soft(blue)) + 1.6 * soft(blue)
hgt *= k
dx = (np.roll(hgt, -1, 1) - np.roll(hgt, 1, 1)) * 0.5 * 6
dy = (np.roll(hgt, -1, 0) - np.roll(hgt, 1, 0)) * 0.5 * 6
n = np.stack([-dx, dy, np.ones_like(dx)], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True)
n = dilate(n * 0.5 + 0.5, cov, 6)
Image.fromarray((n * 255 + 0.5).astype(np.uint8)).save(out + '/nrm.png')
mr = np.stack([furm, rough, metal], -1)
mr = dilate(mr, cov, 40)
Image.fromarray((np.clip(mr, 0, 1) * 255 + 0.5).astype(np.uint8)).save(out + '/mr.png')
Image.fromarray((dilate(emi, cov, 40) * 255 + 0.5).astype(np.uint8)).save(out + '/emi.png')
# debug preview of the material classes
dbg = np.zeros((H, W, 3), np.float32)
dbg[fur] = (0.9, 0.6, 0.2); dbg[crown] = (1, 1, 0); dbg[silver] = (0.8, 0.8, 1); dbg[blue] = (0.1, 0.2, 0.9); dbg[mint] = (0, 1, 0.6); dbg[pink] = (1, 0.3, 0.7); dbg[ruby] = (1, 0, 0); dbg[dark] = (0.2, 0.2, 0.2)
Image.fromarray((dbg * 255).astype(np.uint8)).resize((1024, 1024)).save(out + '/classes.png')
print('done')
