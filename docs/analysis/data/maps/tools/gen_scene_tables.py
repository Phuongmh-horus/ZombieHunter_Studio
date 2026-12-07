#!/usr/bin/env python3
"""Sinh bảng Markdown (spawn, điểm dừng, người chơi) từ *.summary.json -> stdout."""
import json,sys,os,glob
base=os.path.join(os.path.dirname(__file__),'..')
NAMES={'scene_wwz02_section1':'wwz02 s1 (ga/quảng trường bệnh viện)','scene_wwz03_section3':'wwz03 s3','Map6_Zombie':'Map6_Zombie (hầm cao tốc)','Map6_Zombie_Test':'Map6_Zombie_Test','scene_wwz_map_6_round_9':'map_6_round_9 (bệnh viện trong nhà)','scene_WWZ08-section1':'WWZ08 s1','Map_1':'Map_1 (WWZ08)','Map_Pefoment':'Map_Pefoment','CreateZombie':'CreateZombie'}
def f(p): return '(%.1f, %.1f, %.1f)'%tuple(p)
for n in ['scene_wwz02_section1','scene_wwz03_section3','Map6_Zombie','Map6_Zombie_Test','scene_wwz_map_6_round_9','scene_WWZ08-section1','Map_1','Map_Pefoment','CreateZombie']:
    o=json.load(open(f'{base}/{n}.summary.json')); P=o['player']
    print(f"\n### {NAMES[n]}\n")
    print(f"- Người chơi: camera {f(P['cameraPos'])}, pitch {P['cameraRot'][0]}°, góc ngang ±{P['hLimit'][1]}°, dọc ±{P['vLimit'][1]}°, điểm bị tấn công (`LocalPlayer._localPlayer`) {f(P['targetPoint'])}")
    print(f"- Config: `{(o.get('config') or '—').split('#')[-1]}`")
    print("\n| BotType | Số đường | Điểm/đường | Spawn (x∈, z∈, y) | Điểm dừng cuối (x∈, z∈, y) | Quãng đường (m) | Dừng cách người chơi (m) | AttackPoints |\n|---|---:|---|---|---|---|---|---:|")
    for bt,r in o['routes'].items():
        ws=[w for w in r['ways'] if 'stats' in w]
        if not ws: continue
        S=[w['stats'] for w in ws]; npts=sorted(set(len(w['points']) for w in ws))
        att=sum(len(w['attack']) for w in ws)//max(1,sum(1 for w in ws if w['attack'])) if any(w['attack'] for w in ws) else 0
        print(f"| {bt} | {len(ws)} | {','.join(map(str,npts))} | x {min(s['start'][0] for s in S):.1f}…{max(s['start'][0] for s in S):.1f}, z {min(s['start'][2] for s in S):.1f}…{max(s['start'][2] for s in S):.1f}, y {min(s['yStart'] for s in S):.2f} | x {min(s['end'][0] for s in S):.1f}…{max(s['end'][0] for s in S):.1f}, z {min(s['end'][2] for s in S):.1f}…{max(s['end'][2] for s in S):.1f}, y {min(s['yEnd'] for s in S):.2f} | {min(s['len'] for s in S):.0f}–{max(s['len'] for s in S):.0f} | {min(s['endToTarget3D'] for s in S):.1f}–{max(s['endToTarget3D'] for s in S):.1f} | {att} |")
