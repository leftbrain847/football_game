import json,statistics as st
from collections import defaultdict
P=defaultdict(lambda:defaultdict(dict))
for l in open('/tmp/nd/half.jsonl'):
    r=json.loads(l)
    if r['tag']=='lead': continue
    a,b=r['on'],r['off']; P[r['tag']][r['dir'],r['y']][r['flip']]=a['pts']/a['g']-b['pts']/b['g']
def pairs(t): return [(k[0][-2:],sum(v.values())/2) for k,v in P[t].items() if len(v)==2]
for name,ts in (('borrow',['borrow_film','borrow_with_matrix','w_borrow']),('fade',['fade_last','w_fade']),('personnel',['see_men','w_personnel'])):
    for n,tt in ((name+' now',ts[-1:]),(name+' all',ts)):
        x=[v for t in tt for _,v in pairs(t)]
        if len(x)>2: e=st.stdev(x)/len(x)**.5; print('%-14s %3d seasons  %+.2f +- %.2f  (%.1f)'%(n,2*len(x),st.mean(x),e,st.mean(x)/e))
