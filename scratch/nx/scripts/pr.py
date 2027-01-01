import json,sys,math
R={}
for l in open(sys.argv[1]): d=json.loads(l);R.setdefault((d['L'],d['y']),{})[d['name']]=d
names=sorted({n for v in R.values() for n in v});base=sys.argv[2]
for n in names:
  if n==base: continue
  P=[(sum(v[n]['pts'])/len(v[n]['pts'])-sum(v[base]['pts'])/len(v[base]['pts'])) for v in R.values() if n in v and base in v]; E=[v[n]['epa']/v[n]['snaps']-v[base]['epa']/v[base]['snaps'] for v in R.values() if n in v and base in v]
  G=[a-b for v in R.values() if n in v and base in v for a,b in zip(v[n]['pts'],v[base]['pts'])]
  m=sum(G)/len(G);se=(sum((g-m)**2 for g in G)/(len(G)-1)/len(G))**.5
  print(n,'less',base,len(P),'seasons',len(G),'games: points a game',round(m,2),'+-',round(se,2),' EPA a snap',round(sum(E)/len(E),4),'by season',[round(x,1) for x in P])
