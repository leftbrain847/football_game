import json,sys
S,y=sys.argv[1:3];N=int(sys.argv[3]) if len(sys.argv)>3 else 8
d=json.load(open(f'/tmp/deep_{S}/y{y}.json'));P=d['plays'];T=sum(p['l'][0] for p in P)
print(f"== {S} y{y} ppg {d['ppg']:.1f} snaps {T} plays {len(P)} keys {d['keys']}")
def r(p):
    n,yd,su,td,to,e=p['l'];g=p['program'] or {};pr=(g.get('pass') or {});rt=pr.get('routes') or {}
    s=','.join(k+':'+'>'.join(f"{round(w['dx'],0):.0f}/{round(w['dy'],0):.0f}" for w in (v.get('waypoints') or v.get('path') or [])) if isinstance(v,dict) else k+':'+str(v)[:60] for k,v in rt.items())
    return f"{(g.get('name') or p['id'])[:26]:26} {p['family']:30} n{n:5} {100*n/T:4.1f}% yds {yd/n:5.1f} epa {e/100/n:+.2f} succ {100*su/n:.0f}% td {100*td/n:.1f}% to {100*to/n:.1f}% teams {p.get('teams')} born {p.get('born')} | {g.get('concept')} reads {pr.get('reads')} {s[:260]}"
print('-- most run');[print(r(p)) for p in sorted(P,key=lambda p:-p['l'][0])[:N]]
print('-- best (150+)');[print(r(p)) for p in sorted([p for p in P if p['l'][0]>=150],key=lambda p:-p['l'][5]/p['l'][0])[:N]]
f={}
for p in P:
    k=p['family'].split('/')[0] if p['family'].startswith('pass') else p['family'].split(':')[0]
    a=f.setdefault(k,[0]*6);[a.__setitem__(i,a[i]+p['l'][i]) for i in range(6)]
print('-- fam');[print(f"{k:16} {100*a[0]/T:4.1f}% yds {a[1]/a[0]:.1f} epa {a[5]/100/a[0]:+.2f} td {100*a[3]/a[0]:.1f}% to {100*a[4]/a[0]:.1f}%") for k,a in sorted(f.items(),key=lambda x:-x[1][0])[:12]]
