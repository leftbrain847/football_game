"""What each bar keeps and what it is truly worth: bars.py worth-*.jsonl (saving = points a snap less than its parent)."""
import json,sys,math
R=[json.loads(l) for f in sys.argv[1:] for l in open(f)]
m=lambda p:-p[1]/p[0]
se=lambda p:math.sqrt(max(0,p[2]-p[1]**2/p[0])/(p[0]-1)/p[0])
mean=lambda a:sum(a)/max(1,len(a))
T=[m(r['real']) for r in R]; v=mean([(t-mean(T))**2 for t in T]); noise=mean([se(r['real'])**2 for r in R])
print(len(R),'ideas; true mean %.3f, spread of true worth %.3f (noise taken off), a pair swings %.2f'%(mean(T),math.sqrt(max(0,v-noise)),mean([se(r['real'])*math.sqrt(r['real'][0]) for r in R])))
def slope(k,sel=R):
    x=[m(r[k]) for r in sel]; y=[m(r['real']) for r in sel]; mx,my=mean(x),mean(y); return sum((a-mx)*(b-my) for a,b in zip(x,y))/max(1e-9,sum((a-mx)**2 for a in x))
for k in ('look12','look','fresh48','fresh96','fresh'): print(k,'of what it shows, there: %.0f%%'%(100*slope(k)))
def show(name,keep,cost):
    K=[r for r in R if keep(r)]; c=mean([cost(r) for r in R]); g=mean([m(r['real']) for r in K])
    print(f"{name:58s} keeps {len(K):3d} ({100*len(K)/len(R):.0f}%) worth {g:+.3f} ±{(math.sqrt(mean([(m(r['real'])-g)**2 for r in K])/max(1,len(K))) if K else 0):.3f}, better {100*mean([m(r['real'])>0 for r in K]):.0f}%, pairs an idea {c:.0f}, gain per 1000 pairs {1000*len(K)*max(0,g)/len(R)/c:.3f}")
early=lambda r:m(r['look12'])>=-.4
show('all',lambda r:True,lambda r:1)
show('classic: 32, bar .1',lambda r:early(r) and m(r['look'])>=.1,lambda r:32 if early(r) else 12)
for lb in (-.1,0,.1):
  for k,n in (('fresh48',48),('fresh96',96),('fresh',192)):
    for b,e in ((.05,.5),(.05,1),(.1,1),(.1,1.5)):
      a=lambda r:early(r) and m(r['look'])>=lb
      show(f'look>={lb}, {k}: {b}, {e} errors',lambda r:a(r) and m(r[k])>=b and m(r[k])>=e*se(r[k]),lambda r:(12 if not early(r) else 32+(n if a(r) else 0)))
for key in ('sit','kind','crossed'):
  for val in sorted({str(r[key]) for r in R}):
    S=[m(r['real']) for r in R if str(r[key])==val]; print(key,val,len(S),'%.3f'%mean(S))
S=[r for r in R if r['call']!=r['from']]; print('new call',len(S),'%.3f'%mean([m(r['real']) for r in S]))
