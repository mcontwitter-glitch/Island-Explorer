# Review sheets for the colours/ledges pass: python3 scripts/colors-ledges-sheets.py (reads /tmp/cl1, before shots from /tmp/lt2)
import os
from PIL import Image, ImageDraw
S='/tmp/cl1'; O='preview/colors-ledges'; os.makedirs(O, exist_ok=True)
def lab(im, t):
    d=ImageDraw.Draw(im); d.rectangle((0,0,len(t)*7+10,18),fill=(15,17,22)); d.text((5,3),t,fill=(255,220,150)); return im
def img(p, w=800, h=450): return Image.open(p).convert('RGB').resize((w,h), Image.LANCZOS)
def nft(i, s=450): return Image.open('public/assets/nft/island-%d.webp'%i).convert('RGB').resize((s,s), Image.LANCZOS)
th=[('Lava',51,'h-BLava'),('Diamond',83,'g-BDiamond'),('Mountain',33,'f-BMountain'),('Frozen',34,'e-BFrozen'),('Desert',52,'g-BDesert')]
sh=Image.new('RGB',(450+800,450*len(th)),(15,17,22))
for r,(n,i,v) in enumerate(th):
    sh.paste(lab(nft(i),'MultiSea art #%d (%s)'%(i,n)),(0,r*450)); sh.paste(lab(img(S+'/'+v+'.png'),n+' island in game (after)'),(450,r*450))
sh.save(O+'/islands-vs-art.png')
# Mountain before/after
m=Image.new('RGB',(1600,450),(15,17,22))
m.paste(lab(img('/tmp/lt2/c-BMountain.png'),'Mountain island BEFORE: flat-topped ledge pillars'),(0,0)); m.paste(lab(img(S+'/f-BMountain.png'),'Mountain island AFTER: one natural granite peak'),(800,0))
m.save(O+'/mountain-before-after.png')
# closer lava: crop of the 1440x810 shot next to the art, plus before
L=Image.open(S+'/h-BLava.png').convert('RGB'); w,h=L.size; c=L.crop((int(w*0.18),int(h*0.22),int(w*0.82),int(h*0.78))).resize((800,700),Image.LANCZOS)
B=Image.open('/tmp/lt2/d-BLava.png').convert('RGB'); bw,bh=B.size; bc=B.crop((int(bw*0.18),int(bh*0.22),int(bw*0.82),int(bh*0.78))).resize((800,700),Image.LANCZOS)
lv=Image.new('RGB',(700+800+800,700),(15,17,22))
lv.paste(lab(nft(51,700),'MultiSea art #51 (Lava)'),(0,0)); lv.paste(lab(bc,'Lava BEFORE (closer crop)'),(700,0)); lv.paste(lab(c,'Lava AFTER (closer crop)'),(1500,0))
lv.save(O+'/lava-closer-vs-art.png')
print('ok')
