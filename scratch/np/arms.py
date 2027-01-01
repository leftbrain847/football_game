"""New plays' share, books and the climb, arm by arm. python3 arms.py name=<glob with {s}> ..."""
import json,sys,statistics as S
SE=(11,12,13,2027)
def se(v): return S.stdev(v)/len(v)**.5
R={}
for a in sys.argv[1:]:
    n,g=a.split('=');R[n]={}
    for s in SE:
        try: v=[json.loads(l) for l in open(g.replace('{s}',str(s)))]
        except FileNotFoundError: continue
        if len(v)<10: print(n,s,'only',len(v)); continue
        L=v[7:10];b=v[9]['adapt']['books'];R[n][s]=dict(early=S.mean(x['ppg'] for x in v[:2]),late=S.mean(x['ppg'] for x in L),share=100*S.mean(x['newShare'] for x in L),ppd=S.mean(x['ppd'] for x in L),kept=sum(x['adapt']['invented'] for x in v),tried=sum(x['adapt']['tried'] for x in v),copied=sum(x['adapt']['copied'] for x in v),top=100*S.mean(x['topShare'] for x in L),books=b,summer=S.mean(x['summerS'] for x in v))
        R[n][s]['climb']=R[n][s]['late']-R[n][s]['early']
for n,r in R.items():
    print('==',n)
    for s,d in r.items(): print(s,{k:(round(x,2) if isinstance(x,float) else x) for k,x in d.items()})
    if len(r)>1: print('mean',{k:round(S.mean(d[k] for d in r.values()),2) for k in('early','late','climb','share','ppd','kept','copied','top','summer')})
N=list(R)
for i,a in enumerate(N):
    for b in N[i+1:]:
        q=[s for s in SE if s in R[a] and s in R[b]]
        if len(q)>1: print(a,'less',b,len(q),{k:f"{S.mean(R[a][s][k]-R[b][s][k] for s in q):.1f} +- {se([R[a][s][k]-R[b][s][k] for s in q]):.1f}" for k in('climb','share','late','ppd','kept')})
