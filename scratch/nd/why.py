import json,os
from collections import defaultdict
for s in (21,24):
    f=f'/tmp/nd/aged-{s}/why.json'
    if not os.path.exists(f): continue
    W=json.load(open(f)); L=json.load(open(f'/tmp/nd/cells-{s}.json')); 
    T={}
    for l in open(f'/tmp/nd/aged-{s}/truth.jsonl'):
        p,c,n,a,q,r=json.loads(l); T[f'{c}|{p}']=a/n
    for name,X in list(W.items())+[('truth, 160',None)]:
        x={k:v[1]/v[0] for k,v in X.items()} if X else {k:T[k] for k in W['base'] if k in T}
        g=defaultdict(list)
        for k,t in x.items():
            if k in L: g[k.split('|')[1]].append((*L[k],t))
        num=den=ss=0
        for v in g.values():
            N=sum(a[0] for a in v); me=sum(a[1] for a in v)/N; mt=sum(a[0]*a[2] for a in v)/N
            for n,e,t in v: num+=(e-n*me)*(t-mt); den+=n*(t-mt)**2; ss+=n*(e/n-me)**2
        print(s,name.ljust(18),'slope %.2f +- %.2f  r %.2f  practice level %.2f'%(num/den,1.35/den**.5,num/(den*ss)**.5,sum(x.values())/len(x)))
