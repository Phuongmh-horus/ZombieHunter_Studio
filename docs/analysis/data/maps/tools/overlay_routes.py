#!/usr/bin/env python3
"""Vẽ đường đi zombie (từ *.summary.json) lên ảnh nhìn từ trên xuống (*_top.png, camera ortho tâm (3,24), nửa cạnh 34 m)."""
import json,sys,os
from PIL import Image,ImageDraw,ImageFont
COL={'zombieNorsuit':(255,80,80),'zombieNornurse':(255,160,40),'zombieNornursemix':(255,230,60),'zombieNorwormanmix':(120,255,120),'zombieNorwormanmixClim':(60,255,200),'BossChainsaw':(255,0,255),'zombieNorCrawl':(80,160,255),'BossOgre':(255,255,255),'ZombieSuicide':(200,120,255)}
C=(3,24);H=34;S=1024
def px(p): return ((p[0]-C[0])/(2*H)*S+S/2, S/2-(p[2]-C[1])/(2*H)*S)
def run(name):
    base=os.path.dirname(__file__)+'/..'
    o=json.load(open(f'{base}/{name}.summary.json')); im=Image.open(f'{base}/img/{name}_top.png').convert('RGB'); d=ImageDraw.Draw(im,'RGBA')
    for bt,r in o['routes'].items():
        c=COL.get(bt,(200,200,200))
        for w in r['ways']:
            pts=[px(p['pos']) for p in w['points']]
            if len(pts)>1: d.line(pts,fill=c+(150,),width=2)
            if pts: d.ellipse([pts[0][0]-5,pts[0][1]-5,pts[0][0]+5,pts[0][1]+5],outline=c+(255,),fill=c+(120,))
            for a in w['attack']:
                q=px(a['pos']); d.rectangle([q[0]-4,q[1]-4,q[0]+4,q[1]+4],outline=(255,255,255,255))
    P=o['player']; q=px(P.get('cameraPos') or P['viewPos']); d.polygon([(q[0],q[1]-9),(q[0]-7,q[1]+7),(q[0]+7,q[1]+7)],fill=(0,255,0,255))
    for k,pts in o['rewardPoints'].items():
        for p in pts:
            q=px(p); d.ellipse([q[0]-6,q[1]-6,q[0]+6,q[1]+6],outline=(0,255,255,255),width=2)
    for s in o['sewers']:
        q=px(s['pos']); d.ellipse([q[0]-9,q[1]-9,q[0]+9,q[1]+9],outline=(255,128,0,255),width=3)
    y=8
    for bt,c in COL.items():
        if bt in o['routes']: d.rectangle([8,y,22,y+12],fill=c+(255,)); d.text((28,y),f"{bt} x{len(o['routes'][bt]['ways'])}",fill=(255,255,255,255)); y+=16
    d.text((8,y+4),'o=spawn  []=attack pt  green^=player  cyan=reward  orange=sewer',fill=(255,255,255,255))
    im.save(f'{base}/img/{name}_routes.png')
for n in ['scene_wwz02_section1','scene_wwz03_section3','Map6_Zombie','scene_wwz_map_6_round_9']: run(n)
