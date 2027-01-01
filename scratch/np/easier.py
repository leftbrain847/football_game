"""The easiest bar that still keeps bad ideas under 15% (order 23:55 ET): all measured ideas, resampled. python3 easier.py <jsonl...>"""
import json,sys,statistics as S,numpy as np
rng=np.random.default_rng(1);G=np.array([-.6,-.4,-.2,0,.1,.2,.3,.4,.6])
sets=[[json.loads(l) for l in open(f)] for f in sys.argv[1:]]
def true(rows):
    g=[S.mean(r['d']) for r in rows];se=[S.stdev(r['d'])/len(r['d'])**.5 for r in rows];tv=max(0,S.variance(g)-S.mean(e*e for e in se));m=S.mean(g)
    return np.array([x*tv/(tv+e*e)+m*e*e/(tv+e*e) for x,e in zip(g,se)])
print('look goOn confirm errors margin | kept at true gap 0 .1 .2 .4 | a set: kept of 100, really worse, good caught')
D=[np.array(r['d'])-np.mean(r['d']) for s in sets for r in s]
def rates(look,go,conf,z,mar,T=300):
    out=np.zeros(len(G))
    for d in D:
        a=rng.choice(d,(T,look)).mean(1);x=rng.choice(d,(T,conf));h=x[:,:conf//2].mean(1);m=x.mean(1);e=x.std(1,ddof=1)/conf**.5
        for i,s in enumerate(G): out[i]+=((a+s>=go)&(h+s>=0)&(m+s>=mar)&(m+s>=z*e)).mean()
    return out/len(D)
for go in(-.1,-.3):
  for conf in(160,):
    for z,mar in((1.5,.1),(1.2,.1),(1.0,.1),(.8,.1),(.5,.1),(1.0,.05),(.8,.05),(.5,.05)):
        P=rates(32,go,conf,z,mar);t=''
        for s in sets:
            v=true(s);k=np.interp(v,G,P);t+=f" | {100*k.mean():.0f} {k[v<0].sum()/k.sum():.2f} {k[v>.1].mean():.2f}"
        print(go,conf,z,mar,'|',*(f'{P[i]:.3f}' for i in(3,4,5,7)),t)
