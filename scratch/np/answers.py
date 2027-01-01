"""Kept plays against the calls met, the matrix's pick and the best call found. python3 answers.py <ans-*.jsonl>"""
import json,sys,statistics as S
from collections import Counter
r=[json.loads(l) for f in sys.argv[1:] for l in open(f)]
def m(n,v): print(f"{n:34}{len(v):3} {S.mean(v):6.3f} +- {S.stdev(v)/len(v)**.5:.3f}   above 0: {sum(x>0 for x in v)}") if len(v)>1 else None
for lab,q in [('all',r)]+[(l,[x for x in r if x['league']==l]) for l in sorted({x['league'] for x in r})]+[(k,[x for x in r if x['kind']==k]) for k in('pass','run')]:
    print('==',lab,len(q))
    for c in('met','said','best'):
        p=[x for x in q if c in x['idea'] and c in x['yard']]
        m('idea '+c,[x['idea'][c] for x in p]);m('yard '+c,[x['yard'][c] for x in p]);m('   idea less yard, '+c,[x['idea'][c]-x['yard'][c] for x in p])
    for w in('idea','yard'):
        m(w+': matrix pick less met',[x[w]['said']-x[w]['met'] for x in q if 'said' in x[w]]);m(w+': best found less met',[x[w]['best']-x[w]['met'] for x in q])
print('picks',Counter(x['idea'].get('saidCall') for x in r).most_common(8));print('best',Counter(x['idea']['bestCall'] for x in r).most_common(12))
print('same call',sum(x['idea'].get('saidCall')==x['idea']['bestCall'] for x in r))
