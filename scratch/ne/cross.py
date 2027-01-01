"""Points a game of the half with evolving defenses against the half without, in games between them: cross.py <seasons.jsonl>..."""
import json,sys,math
G={}
for f in sys.argv[1:]:
    for l in open(f):
        r=json.loads(l); c=r.get('cross')
        if not c: continue
        G.setdefault((r['arm'],r['seed']),[]).append((r['y'],c['g'],c['w'],c['pf'],c['pa'],r['ppg'],r['ppd'],r.get('defenses')))
per={}
for k,v in sorted(G.items()):
    print(k,' '.join(f"y{y}:{(pf-pa)/g:+.1f}({ppg:.0f})" for y,g,w,pf,pa,ppg,ppd,d in v))
    n=sum(x[1] for x in v[1:]) or 1; print('   after y1: margin %+.2f a game, allowed %.1f scored %.1f, wins %.0f%% of %d; kept %s'%(sum(x[3]-x[4] for x in v[1:])/n,sum(x[4] for x in v[1:])/n,sum(x[3] for x in v[1:])/n,100*sum(x[2] for x in v[1:])/n,n,[x[7] and x[7]['kept'] for x in v]))
