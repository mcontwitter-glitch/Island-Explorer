import os
from PIL import Image, ImageDraw
S='/tmp/lt-shots'; O='preview/lava-trees'; os.makedirs(O, exist_ok=True)
def lab(im, t):
    d=ImageDraw.Draw(im); d.rectangle((0,0,len(t)*7+10,18),fill=(15,17,22)); d.text((5,3),t,fill=(255,220,150)); return im
def img(p, w=800, h=450):
    return Image.open(p).convert('RGB').resize((w,h))
def nft(i, s=450):
    return Image.open('public/assets/nft/island-%d.webp'%i).convert('RGB').resize((s,s))
# trees before/after
rows=[('Mountain','BMountain'),('Diamond','BDiamond'),('Lava','BLava')]
sh=Image.new('RGB',(1600,450*len(rows)),(15,17,22))
for r,(n,v) in enumerate(rows):
    sh.paste(lab(img(S+'/before-'+v+'.png'),n+' before'),(0,r*450)); sh.paste(lab(img(S+'/after-'+v+'.png'),n+' after'),(800,r*450))
sh.save(O+'/trees-before-after.png')
# lava before/after + reference
sh=Image.new('RGB',(450+800*2,450),(15,17,22))
sh.paste(lab(nft(69),'MultiSea reference: Lava island #69'),(0,0))
sh.paste(lab(img(S+'/before-BLava.png'),'Lava before (NE side)'),(450,0)); sh.paste(lab(img(S+'/after-BLava.png'),'Lava after (SW side, where flows run)'),(1250,0))
sh.save(O+'/lava-before-after.png')
lab(Image.open(S+'/after-BLava.png').convert('RGB').crop((240,80,640,305)).resize((1067,600)),'Lava after: 2.7x crop (close-up camera render failed)').save(O+'/lava-closeup.png')
# themes vs reference art
th=[('Lava',51,'BLava'),('Diamond',83,'BDiamond'),('Mountain',33,'BMountain'),('Desert',52,'BDesert'),('Frozen',34,'BFrozen')]
th=[t for t in th if os.path.exists(S+'/after-'+t[2]+'.png')]
sh=Image.new('RGB',(450+800,450*len(th)),(15,17,22))
for r,(n,i,v) in enumerate(th):
    sh.paste(lab(nft(i),'MultiSea art #%d (%s)'%(i,n)),(0,r*450)); sh.paste(lab(img(S+'/after-'+v+'.png'),n+' in game (after)'),(450,r*450))
sh.save(O+'/themes-vs-multisea-art.png')
print('ok', len(th))
