
import numpy as np, sys, re
d = open(sys.argv[1], 'rb').read()
i = d.index(b'\n\n'); hdr = d[:i]; rest = d[i+2:]
j = rest.index(b'\n'); m = re.match(rb'-Y (\d+) \+X (\d+)', rest[:j]); H, W = int(m.group(1)), int(m.group(2)); p = rest[j+1:]
img = np.zeros((H, W, 4), np.uint8); k = 0
for y in range(H):
    assert p[k] == 2 and p[k+1] == 2; k += 4
    for c in range(4):
        x = 0
        while x < W:
            n = p[k]; k += 1
            if n > 128:
                n -= 128; img[y, x:x+n, c] = p[k]; k += 1
            else:
                img[y, x:x+n, c] = np.frombuffer(p[k:k+n], np.uint8); k += n
            x += n
e = img[..., 3].astype(np.float32)
f = np.where(img[..., 3] > 0, np.ldexp(1.0, (e - 136).astype(np.int32)), 0)
rgb = img[..., :3] * f[..., None]
L = rgb @ np.array([0.2126, 0.7152, 0.0722])
y, x = np.unravel_index(np.argmax(L), L.shape)
u, v = (x + 0.5) / W, (y + 0.5) / H
print('size', W, H, 'max', L.max(), 'u', round(u, 4), 'v', round(v, 4), 'elev_deg', round(90 - v * 180, 2), 'mean upper', L[:H//2].mean(), 'mean lower', L[H//2:].mean())
