import json,os
for S in (2027,11):
  for y in range(1,11):
    f=f'/tmp/dec_{S}/y{y}.json'
    if not os.path.exists(f): continue
    try: d=json.load(open(f))
    except Exception: continue
    a={}
    for k,v in (d['decisions'] or {}).items():
      if not k.startswith('pkg@'): continue
      sit,o=k[4:].split('|'); wr,b=sit.split('-',1); c=a.setdefault(wr,{}).setdefault(o,[0,0,0]); c[0]+=v[0]; c[1]+=v[1]; c[2]+=v[5]/100
    print(S,y,f"{d['ppg']:.0f}",' || '.join(wr+' n%d '%sum(c[0] for c in q.values())+' '.join(f"{o} {100*c[0]/sum(x[0] for x in q.values()):.0f}% {c[1]/c[0]:.1f}y {c[2]/c[0]:+.2f}" for o,c in sorted(q.items(),key=lambda x:-x[1][0])) for wr,q in sorted(a.items()) if wr in('2wr','3wr')))
