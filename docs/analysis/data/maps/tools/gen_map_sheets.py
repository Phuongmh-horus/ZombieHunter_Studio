#!/usr/bin/env python3
"""Sinh docs/maps/data/map_sheets.md + .json: bảng số liệu theo map Studio (s1,s3) từ wwz_houses_survey.json, để viết flow (05_MAP_FLOWS.md) không gõ tay số."""
import json,os,math,statistics as st
base=os.path.dirname(__file__)+'/..'
d=json.load(open(base+'/wwz_houses_survey.json'))
GROUP=[('walk','Walk (normal'),('walk','Walk (horde'),('idle','Idle'),('eater','Eater'),('crawl','Crawl'),('jump','Jump from height'),('dogjump','Dog with StartJump'),('dog','Dog (rush)'),('bighand','BigHand'),('bomber','Bomber'),('ogre','Ogre'),('stinger','Stinger (ranged')]
def grp(b):
    for g,p in GROUP:
        if b.startswith(p): return g
def rng(v,f='%.0f'): return (f%min(v)+'…'+f%max(v)) if v else '-'
out={}; md=[]
for sid,s in d['scenes'].items():
    if not (sid.endswith('_s1') or sid.endswith('_s3')): continue
    eye=s['player']['eye']; G={}
    for h in s['houses']:
        if not h.get('usedAtRuntime'): continue
        for r in h.get('routes',[]):
            g=grp(r['behaviour'])
            if not g: continue
            for p in r['paths']:
                pt=p['points']; sp=pt[0]; stp=pt[-1]
                e=G.setdefault(g,{'n':0,'lat':[],'dist':[],'stop':[],'drop':[],'rise':[],'dy':[],'sy':[]})
                e['n']+=1; e['lat'].append(sp[0]-eye[0]); e['dist'].append(p['spawnToEyeH']); e['stop'].append(p['stopToEyeH']); e['sy'].append(sp[1]-eye[1]+2.184*0)
                if p.get('fall'): e['drop'].append(-p['maxDrop'])
                if p.get('maxRise',0)>0.5: e['rise'].append(p['maxRise'])
    out[sid]={'eye':eye,'turretBaseY':s['player']['turretBaseY'],'groups':{k:{'n':v['n'],'latRange':[min(v['lat']),max(v['lat'])],'latMean':st.mean(v['lat']),'distRange':[min(v['dist']),max(v['dist'])],'stopRange':[min(v['stop']),max(v['stop'])],'drop':[min(v['drop']),max(v['drop'])] if v['drop'] else None,'rise':[min(v['rise']),max(v['rise'])] if v['rise'] else None} for k,v in G.items()}}
    md.append(f"#### {sid} — mắt ({eye[0]:g}, {eye[1]:g}, {eye[2]:g}), sàn turret y {s['player']['turretBaseY']:g}\n")
    md.append('| Nhóm | Đường | Spawn ngang x (m) | Spawn cách mắt (m) | Dừng cách mắt (m) | Rơi (m) | Leo lên (m) |\n|---|---:|---|---|---|---|---|')
    for k in ['walk','idle','eater','crawl','jump','dog','dogjump','bighand','bomber','ogre','stinger']:
        v=G.get(k)
        if not v: continue
        md.append(f"| {k} | {v['n']} | {rng(v['lat'])} | {rng(v['dist'])} | {rng(v['stop'],'%.1f')} | {rng(v['drop'],'%.1f') if v['drop'] else '-'} | {rng(v['rise'],'%.1f') if v['rise'] else '-'} |")
    md.append('')
os.makedirs(base+'/../../../docs/maps/data',exist_ok=True) if False else None
root=os.path.abspath(os.path.join(base,'..','..','..','maps','data'))
os.makedirs(root,exist_ok=True)
json.dump(out,open(root+'/map_sheets.json','w'),ensure_ascii=False,indent=1)
open(root+'/map_sheets.md','w').write('\n'.join(md))
print(len(out),'maps ->',root)
