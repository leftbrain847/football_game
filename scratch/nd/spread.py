import json,math,statistics as st
from collections import defaultdict
for s in (21,22,23,24):
    R=[json.loads(l) for l in open(f'/tmp/nd/aged-{s}/truth.jsonl')]
    T={};E={};run={}
    for p,c,n,a,q,r in R: T[p,c]=a/n; E[p,c]=(q/n-(a/n)**2)/n; run[p]=r
    P=sorted(run,key=lambda p:-run[p]); C=sorted({c for _,c in T}); tot=sum(run.values())
    f={p:run[p]/tot for p in P}
    lv={c:sum(f[p]*T[p,c] for p in P) for c in C}; lerr=math.sqrt(st.mean(sum(f[p]**2*E[p,c] for p in P) for c in C))
    print('\nleague',s,'snap sd %.2f'%math.sqrt(st.mean(E.values())*160))
    sd=st.pstdev(lv.values()); print(' calls against the whole mix: sd %.3f, luck %.3f'%(sd,lerr)); o=sorted(C,key=lambda c:lv[c]); print('  ',' '.join(f'{c} {lv[c]:.2f}' for c in o[:8]),'...',' '.join(f'{c} {lv[c]:.2f}' for c in o[-4:]))
    for name,ps in (('top 10',P[:10]),('all',P)):
        v=[];k=[]
        for p in ps:
            m=st.mean(T[p,c] for c in C); d=[T[p,c]-m for c in C]; v.append(st.mean(x*x for x in d)-st.mean(E[p,c] for c in C))
            lm=st.mean(lv[c] for c in C); k.append(st.mean((x-(lv[c]-lm))**2 for x,c in zip(d,C))-st.mean(E[p,c] for c in C))
        print('  ',name,'real spread of calls against a play %.3f; of it beyond the call itself %.3f'%(math.sqrt(max(0,st.mean(v))),math.sqrt(max(0,st.mean(k)))))
    cov=defaultdict(list)
    for c in C: cov[c.split('+')[0]].append(c)
    a=b=0;n=0
    for p in P[:10]:
        for cs in cov.values():
            m=st.mean(T[p,c]-lv[c] for c in cs)
            for c in cs: a+=(T[p,c]-lv[c]-m)**2; n+=1
    print('   beyond play x coverage (rushers inside it): %.3f'%math.sqrt(max(0,a/n*1.5-st.mean(E[p,c] for p in P[:10] for c in C))))
    print('   top10 share of snaps %.2f'%sum(f[p] for p in P[:10]))
