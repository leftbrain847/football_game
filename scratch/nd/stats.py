import json,sys,statistics as st
from collections import defaultdict
d=defaultdict(list)
for l in open('/tmp/nd/half.jsonl'):
    r=json.loads(l)
    if r['tag']=='lead': continue
    a,b=r['on'],r['off']
    d[r['tag']].append((r['dir'][-2:],r['y'],r['flip'],a['pts']/a['g']-b['pts']/b['g'],a['epa']/a['n']-b['epa']/b['n'],a['yds']/a['n']-b['yds']/b['n'],a['wins']/a['g']-.5))
for t,v in d.items():
    # swap pairs: average the two flips of a league-season, which takes the teams out
    p=defaultdict(list)
    for x in v: p[x[0],x[1]].append(x)
    full=[[sum(c)/2 for c in zip(*[y[3:] for y in q])] for q in p.values() if len(q)==2]
    print(t,len(v),'season runs,',len(full),'pairs')
    for i,n in enumerate(['points allowed a game','EPA allowed a snap','yards a snap','win share']):
        c=[f[i] for f in full]
        if len(c)>1: print('   %-24s %+.4f +- %.4f'%(n,st.mean(c),st.stdev(c)/len(c)**.5))
    for s in sorted({k[0] for k in p}): print('    league',s,'%+.2f'%st.mean([sum(y[3] for y in q)/2 for k,q in p.items() if k[0]==s and len(q)==2]) if any(k[0]==s and len(q)==2 for k,q in p.items()) else '')
