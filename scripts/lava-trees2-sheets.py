import os
from PIL import Image, ImageDraw
S='/tmp/lt2'; O='preview/lava-trees2'; os.makedirs(O, exist_ok=True)
def lab(im, t):
    d=ImageDraw.Draw(im); d.rectangle((0,0,len(t)*7+10,18),fill=(15,17,22)); d.text((5,3),t,fill=(255,220,150)); return im
def img(p, w=800, h=450): return Image.open(p).convert('RGB').resize((w,h), Image.LANCZOS)
def nft(i, s=450): return Image.open('public/assets/nft/island-%d.webp'%i).convert('RGB').resize((s,s), Image.LANCZOS)
th=[('Lava',51,'d-BLava'),('Diamond',83,'c-BDiamond'),('Mountain',33,'c-BMountain'),('Frozen',34,'c-BFrozen'),('Desert',52,'c-BDesert')]
sh=Image.new('RGB',(450+800,450*len(th)),(15,17,22))
for r,(n,i,v) in enumerate(th):
    sh.paste(lab(nft(i),'MultiSea art #%d (%s)'%(i,n)),(0,r*450)); sh.paste(lab(img(S+'/'+v+'.png'),n+' island in game'),(450,r*450))
sh.save(O+'/islands-vs-multisea-art.png')
lab(Image.open(S+'/d-BLava.png').convert('RGB'),'Lava island in game: animated lava rivers from the crater + glowing cracks (1280x720)').save(O+'/lava-island-large.png')
print('ok')
