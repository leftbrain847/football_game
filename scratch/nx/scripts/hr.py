import json,sys
R={}
for l in open(sys.argv[1]): d=json.loads(l);R.setdefault(d['name'],[]).append(d)
for n,v in R.items():
  g=[x for d in v for x in d['d']];m=sum(g)/len(g);se=(sum((x-m)**2 for x in g)/(len(g)-1)/len(g))**.5;w=sum((x>0)+.5*(x==0) for x in g)/len(g)
  print(n,len(v),'half seasons',len(g),'games: ahead by',round(m,2),'+-',round(se,2),'wins',round(100*w,1),'%')
