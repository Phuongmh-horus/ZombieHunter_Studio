#!/usr/bin/env python3
"""Tóm tắt dump components.json (từ Unity MCP) của một scene PLA thành summary.json: người chơi, đường đi, spawn, cống, bot đặt tay."""
import json,re,sys,math,glob,os
def parse_ref(s):
    m=re.match(r'^(?:asset:(.*?)#)?(.*?) @\[(.*?)\] r\[(.*?)\](?: <(\w+)>)?$',s)
    if not m: return {'raw':s}
    return {'asset':m.group(1),'path':m.group(2),'pos':[float(x) for x in m.group(3).split(',')],'rot':[float(x) for x in m.group(4).split(',')],'type':m.group(5)}
def lst(f,prefix):
    n=f.get(prefix+'.Array.size',0); return [f.get('%s.Array.data[%d]'%(prefix,i)) for i in range(n)]
def summarize(fn):
    d=json.load(open(fn)); C=d['components']; out={'scene':d['scene']}
    one=lambda t:[c for c in C if c['type']==t]
    pv=one('PlayerView')
    if pv:
        f=pv[0]['f']; cam=parse_ref(f['CameraTrans']); out['player']={'viewPos':pv[0]['pos'],'cameraPos':cam.get('pos'),'cameraRot':cam.get('rot'),'hLimit':[f['_viewHorizontalThreshold.x'],f['_viewHorizontalThreshold.y']],'vLimit':[f['_viewVerticalThreshold.x'],f['_viewVerticalThreshold.y']],'initTotalRotate':[f['_totalRotate.x'],f['_totalRotate.y']],'sens':f['_sensitivity'],'slerp':f['_slerpFactor'],'weaponView':f['WeaponView'],'limitRotate':f['IsLimitRotate'],'path':pv[0]['path']}
    lp=one('LocalPlayer')
    if lp:
        f=lp[0]['f']; out['player']['targetPoint']=parse_ref(f['_localPlayer']).get('pos'); out['player']['explosionPoint']=parse_ref(f['_posExplosion']).get('pos')
    hp=one('PlayerHP')
    if hp: out['player']['hpFields']={k:v for k,v in hp[0]['f'].items() if not k.endswith('ID') and 'Array' not in k and 'Gradient' not in k}
    g=one('GamePlayManager')
    if g:
        f=g[0]['f']; out['config']=f.get('configBotInGame'); out['gameResult']=f.get('gameResultData'); out['turn']=f.get('Turn')
    # spawns
    sp=[]
    for c in one('Spawn'):
        sp.append({'path':c['path'],'botType':c['f']['botType'],'rewardType':c['f']['rewardType'],'active':c['activeInHierarchy']})
    out['spawns']=sp
    # paths
    pm=one('PathManager'); routes={}
    P=out.get('player',{}); tgt=P.get('targetPoint') or P.get('cameraPos') or [0,0,0]
    if pm:
        f=pm[0]['f']; n=f.get('Listwaypoint.Array.size',0)
        for i in range(n):
            base='Listwaypoint.Array.data[%d]'%i
            bt=f.get(base+'.botType'); ways=[]
            wn=f.get(base+'._wayPointlist.Array.size',0)
            for j in range(wn):
                wb='%s._wayPointlist.Array.data[%d]'%(base,j)
                pts=[parse_ref(x) for x in lst(f,wb+'.WayPoints') if x and x!='null']
                ats=[parse_ref(x) for x in lst(f,wb+'.AttackWayPoints') if x and x!='null']
                ways.append({'isUse':f.get(wb+'.IsUse'),'points':[{'name':p.get('path','').split('PathWayPoint/')[-1],'pos':p.get('pos'),'active':None} for p in pts],'attack':[{'name':p.get('path','').split('PathWayPoint/')[-1],'pos':p.get('pos')} for p in ats]})
            sample=f.get(base+'.SamplePrefab'); 
            routes[bt]={'samplePrefab':sample,'wayPointTotal':f.get(base+'.WayPointTotal'),'ways':ways}
    out['routes']=routes
    # route stats
    for bt,r in routes.items():
        for w in r['ways']:
            pts=[p['pos'] for p in w['points']]
            if not pts: continue
            L=sum(math.dist(pts[k],pts[k+1]) for k in range(len(pts)-1))
            ys=[p[1] for p in pts]
            w['stats']={'start':pts[0],'end':pts[-1],'len':round(L,2),'yStart':ys[0],'yEnd':ys[-1],'yMin':min(ys),'yMax':max(ys),'maxStepDy':round(max([abs(ys[k+1]-ys[k]) for k in range(len(ys)-1)] or [0]),2),'endToTargetXZ':round(math.dist([pts[-1][0],pts[-1][2]],[tgt[0],tgt[2]]),2),'endToTarget3D':round(math.dist(pts[-1],tgt),2)}
    # reward pts
    sr=one('SpawnRewardManager'); rew={}
    if sr:
        f=sr[0]['f']
        for i in range(f.get('spawnRewardList.Array.size',0)):
            b='spawnRewardList.Array.data[%d]'%i; rt=f.get(b+'.rewardType'); pts=[]
            for j in range(f.get(b+'.spawnPointPoint.Array.size',0)):
                pts+= [parse_ref(x).get('pos') for x in lst(f,'%s.spawnPointPoint.Array.data[%d].SpawnPoint'%(b,j)) if x]
            rew[rt]=pts
    out['rewardPoints']=rew
    out['sewers']=[{'path':c['path'],'pos':c['pos'],'active':c['activeInHierarchy'],'delay':c['f'].get('_delayTime'),'radius':c['f'].get('radius'),'power':c['f'].get('power'),'centerOfExplosion':parse_ref(c['f']['centerOfExplosion']).get('pos') if c['f'].get('centerOfExplosion') else None} for c in one('SewerController')]
    placed=[]
    for t in ('BotNetwork','HumanMoveBase','botZomNorsuit','Detector','BinhGa'):
        for c in one(t):
            placed.append({'type':t,'path':c['path'],'pos':c['pos'],'rot':c['rot'],'active':c['activeInHierarchy'],'prefab':c['prefab'].split('/')[-1],'f':{k:v for k,v in c['f'].items() if not k.endswith('ID') and 'Array.size' not in k and 'm_Name' not in k and 'Array' not in k}})
    out['placedBots']=placed
    return out
if __name__=='__main__':
    src=sys.argv[1] if len(sys.argv)>1 else os.path.join(os.path.dirname(__file__),'..','unity')
    for fn in sorted(glob.glob(os.path.join(src,'*.components.json'))):
        o=summarize(fn); name=os.path.basename(fn).replace('.components.json','')
        json.dump(o,open(os.path.join(src,'..',name+'.summary.json'),'w'),ensure_ascii=False,indent=1)
        print(name,'routes',{k:len(v['ways']) for k,v in o['routes'].items()},'placed',len(o['placedBots']))
