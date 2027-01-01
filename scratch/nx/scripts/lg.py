# long leagues: points, share of snaps from new plays, different plays in use, over seasons 8 to 10
import json,sys,os
S=sys.argv[1];R={}
for arm in sys.argv[2:]:
  for s in ('11','2027','12','13'):
    o=[]
    for y in (8,9,10):
      f=f'{S}/{arm}/{s}/y{y}.json'
      if not os.path.exists(f): break
      j=json.load(open(f));P=j['tape']['plays'];n=sum(v[0] for v in P.values());o.append((j['ppg'],sum(v[0] for k,v in P.items() if not k.startswith('base.'))/n,sum(1 for v in P.values() if v[0]>=20)))
    if len(o)==3: R[arm,s]=[sum(x[i] for x in o)/3 for i in range(3)]; f1=json.load(open(f'{S}/{arm}/{s}/y1.json'))['ppg']; print(arm,s,'points %.1f (from %.1f), new plays %.0f%%, %.0f different plays'%(R[arm,s][0],f1,100*R[arm,s][1],R[arm,s][2]))
a,b=sys.argv[2:4];d=[R[a,s][0]-R[b,s][0] for s in ('11','2027','12','13') if (a,s) in R and (b,s) in R]
if d: m=sum(d)/len(d);print('difference',[round(x,1) for x in d],'mean',round(m,1),'+-',round((sum((x-m)**2 for x in d)/max(1,len(d)-1)/len(d))**.5,1))
