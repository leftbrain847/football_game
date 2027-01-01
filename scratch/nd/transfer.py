import json,os
from collections import defaultdict
for s in (21,22,23,24):
    if not os.path.exists(f'/tmp/nd/cells-{s}.json'): continue
    T={}
    for l in open(f'/tmp/nd/aged-{s}/truth.jsonl'):
        p,c,n,a,q,r=json.loads(l); T[c,p]=a/n
    allL={tuple(k.split('|')):v for k,v in json.load(open(f'/tmp/nd/cells-{s}.json')).items()}
    L={k:v for k,v in allL.items() if k in T}
    def slope(key,X=T):
        g=defaultdict(list)
        for (c,p),(n,e) in L.items(): g[key(c,p)].append((n,e,X[c,p]))
        num=den=0
        for v in g.values():
            N=sum(x[0] for x in v); me=sum(x[1] for x in v)/N; mt=sum(x[0]*x[2] for x in v)/N
            for n,e,t in v: num+=(e-n*me)*(t-mt); den+=n*(t-mt)**2
        return num/den, 1.35/den**.5
    print(s,'snaps %d of %d'%(sum(v[0] for v in L.values()),sum(v[0] for v in allL.values())),'| across calls, same play: %.2f +- %.2f'%slope(lambda c,p:p),'| across plays, same call: %.2f +- %.2f'%slope(lambda c,p:c))
    by=defaultdict(lambda:[0,0,0])
    avg=defaultdict(lambda:[0,0])
    for (c,p),(n,e) in L.items(): avg[p][0]+=n; avg[p][1]+=e
    for (c,p),(n,e) in L.items(): b=by[c]; b[0]+=n; b[1]+=e-n*avg[p][1]/avg[p][0]; 
    w={p:avg[p][0] for p in avg}; W=sum(w.values()); lv={c:sum(w[p]*T[c,p] for p in w)/W for c in by}; m=sum(by[c][0]*lv[c] for c in by)/sum(b[0] for b in by.values())
    print('   ', '  '.join(f'{c} practice {lv[c]-m:+.2f} games {b[1]/b[0]:+.2f}±{1.35/b[0]**.5:.2f} ({b[0]})' for c,b in sorted(by.items(),key=lambda x:-x[1][0])[:6]))
