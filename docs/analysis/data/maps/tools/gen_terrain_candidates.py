#!/usr/bin/env python3
"""Từ wwz_houses_survey.json sinh docs/maps/data/terrain_candidates.json: mỗi map Studio (s1, s3) -> nhóm hành vi -> tối đa K tuyến tiêu biểu
(điểm thế giới Unity, các chặng dy/dh, khoảng cách dừng->mắt). Dùng làm dữ liệu mẫu cho pipeline Studio (docs/maps/04_STUDIO_SPEC.md)."""
import json,os,sys
base=os.path.dirname(__file__)+'/..'
d=json.load(open(base+'/wwz_houses_survey.json'))
K=int(sys.argv[1]) if len(sys.argv)>1 else 4
GROUP=[('walk','Walk (normal'),('walk','Walk (horde'),('idle','Idle'),('eater','Eater'),('crawl','Crawl'),('jump','Jump from height'),('dog_jump','Dog with StartJump'),('dog','Dog (rush)'),
       ('bighand','BigHand'),('bomber','Bomber'),('ogre','Ogre'),('stinger','Stinger (ranged'),('stinger_wall','Stinger Ambush'),('revenant_wall','Revenant Ambush'),
       ('licker','Licker'),('jumper','Jumper'),('floater','Floater'),('thrower','Thrower'),('fence','Fence climb')]
def grp(b):
    for g,p in GROUP:
        if b.startswith(p): return g
    return None
out={'format':'zh-terrain-candidates','version':1,'note':'Toạ độ Unity thế giới (x phải, y lên, z tiến), mắt người chơi = eye. order của Licker/Jumper/Stinger-wall/Dog-jump/Fence là SUY ĐOÁN (xem wwz_houses_survey.md mục 1). Nguồn: wwz_houses_survey.json','maps':{}}
for sid,s in d['scenes'].items():
    if not (sid.endswith('_s1') or sid.endswith('_s3')): continue
    m={'eye':s['player']['eye'],'fov':s['player']['fov'],'turretBaseY':s['player']['turretBaseY'],'groups':{}}
    for h in s['houses']:
        if not h.get('usedAtRuntime'): continue
        for r in h.get('routes',[]):
            g=grp(r['behaviour'])
            if not g: continue
            for p in r['paths']:
                e={'house':f"{h['list']}/{h['name']} #{h['index']}",'route':r['id'],'behaviour':r['behaviour'],'points':p['points'],'legs':p['legs'],'netDy':p['netDy'],'stopToEyeH':p['stopToEyeH'],'spawnToStopH':p['spawnToStopH'],
                   'flags':[k for k in ('fall','climb','pit') if p.get(k)]}
                m['groups'].setdefault(g,{'count':0,'routes':[]}); G=m['groups'][g]; G['count']+=1; G['routes'].append(e)
    for g,G in m['groups'].items():
        rs=G['routes']
        key=(lambda e:e['netDy']) if g in('jump','dog_jump','fence') else (lambda e:-e['netDy']) if g in('stinger_wall','revenant_wall','licker') else (lambda e:-e['spawnToStopH'])
        rs.sort(key=key)
        step=max(1,len(rs)//K); G['routes']=[rs[i] for i in range(0,len(rs),step)][:K]
    out['maps'][sid]=m
json.dump(out,open(base+'/../../maps/data/terrain_candidates.json'.replace('/../../maps',''),'w') if False else open(os.path.join(base,'..','..','..','maps','data','terrain_candidates.json'),'w'),ensure_ascii=False,separators=(',',':'))
print(os.path.getsize(os.path.join(base,'..','..','..','maps','data','terrain_candidates.json')),'bytes', len(out['maps']),'maps')
for sid,m in out['maps'].items(): print(sid,{g:G['count'] for g,G in m['groups'].items()})
