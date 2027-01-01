"""Which look/confirm sizes keep good ideas and drop lucky ones, resampling the study's snaps."""
import json,sys,random,statistics as S
rows=[json.loads(l) for l in open(sys.argv[1])]
for r in rows:
    n=len(r['d']);m=S.mean(r['d']);r['gap']=m;r['se']=S.stdev(r['d'])/n**.5
print('ideas',len(rows),'sd of a paired difference',round(S.mean(S.stdev(r['d']) for r in rows),2),'sd of one snap',round(S.mean(S.stdev(r['v']) for r in rows),2), round(S.mean(S.stdev(r['y']) for r in rows),2))
g=sorted(r['gap'] for r in rows);tv=max(0,S.variance(g)-S.mean(r['se']**2 for r in rows)) if len(g)>1 else 0
print('gaps (measured): mean',round(S.mean(g),3),'sd',round(S.stdev(g),3),'true sd',round(tv**.5,3),'deciles',[round(g[int(len(g)*q/10)],2) for q in range(10)],'max',round(g[-1],2))
for k in ('pass','run'):
    q=[r['gap'] for r in rows if r['kind']==k]
    if q: print(k,len(q),round(S.mean(q),3))
rng=random.Random(1)
def sim(look,go,conf,z,margin,shift,d,T=400):
    k=c=0;m=S.mean(d);e=[x-m+shift for x in d]
    for _ in range(T):
        if S.fmean(rng.choices(e,k=look))<go: continue
        c+=1;x=rng.choices(e,k=conf);g=S.fmean(x)
        if S.fmean(x[:conf//2])<0: continue
        if g>=margin and g>=z*S.stdev(x)/conf**.5:k+=1
    return k/T,c/T
some=rows
true=[r['gap']*tv/(tv+r['se']**2)+S.mean(g)*r['se']**2/(tv+r['se']**2) for r in rows]
print('look go conf z | keeps at true gap 0,.1,.2,.3,.4,.6 | on these ideas: kept a 100, their mean true gap, good ones (>.1) caught | snaps an idea')
for look,go,conf,z in []:
    if not conf: continue
    grid=[-.6,-.4,-.2,0,.1,.2,.3,.4,.6];P=[S.mean(sim(look,go,conf,z,.1,x,r['d'],120)[0] for r in some) for x in grid];G=[S.mean(sim(look,go,conf,z,.1,x,r['d'],120)[1] for r in some) for x in grid]
    def at(v,Y):
        v=max(grid[0],min(grid[-1],v))
        for a,b,c,d in zip(grid,grid[1:],Y,Y[1:]):
            if v<=b: return c+(d-c)*(v-a)/(b-a)
    k=[at(t,P) for t in true];good=[(t,x) for t,x in zip(true,k) if t>.1]
    print(look,go,conf,z,[round(x,3) for x in P[3:]],'|',round(100*S.mean(k),1),round(sum(t*x for t,x in zip(true,k))/sum(k),2),round(S.mean(x for _,x in good),2) if good else None,'|',round(look+conf*S.mean(at(t,G) for t in true)))
# Classic on the same ideas: 32 snaps, cut at 12 when half a point short of the bar.
def classic(shift,d,T=120):
    m=S.mean(d);e=[x-m+shift for x in d];k=0
    for _ in range(T):
        x=rng.choices(e,k=32);k+=S.fmean(x[:12])>=.1-.5 and S.fmean(x)>=.1
    return k/T
grid=[-.6,-.4,-.2,0,.1,.2,.3,.4,.6]
def table(name,P):
    k=[]
    for v in true:
        v=max(grid[0],min(grid[-1],v))
        for a,b,c,d in zip(grid,grid[1:],P,P[1:]):
            if v<=b: k.append(c+(d-c)*(v-a)/(b-a));break
    good=[x for t,x in zip(true,k) if t>.1];print(name,[round(x,2) for x in P[3:]],'kept a 100',round(100*S.mean(k),1),'mean true gap',round(sum(t*x for t,x in zip(true,k))/sum(k),2),'really worse',round(sum(x for t,x in zip(true,k) if t<0)/sum(k),2),'good caught',round(S.mean(good),2))
table('classic',[S.mean(classic(x,r['d']) for r in some) for x in grid])
table('honest',[S.mean(sim(32,-.1,160,1.5,.1,x,r['d'],120)[0] for r in some) for x in grid])
