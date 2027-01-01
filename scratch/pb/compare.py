"""The same pairs on two builds: python3 -I scratch/pb/compare.py <results a91a087c> <results bfdfd717>"""
import json, statistics as st, sys
se = lambda x: st.stdev(x) / len(x) ** .5
m = lambda L: sum(r['cross']['pf'] - r['cross']['pa'] for r in L) / sum(r['cross']['g'] for r in L)
R = [{(s, h): [json.loads(l) for l in open(f'{d}/mix_{h}-{s}.jsonl')] for s in (14, 15, 16, 17) for h in 'ab'} for d in sys.argv[1:3]]
for name, cut in (('all five', slice(0, 5)), ('seasons 1-2', slice(0, 2)), ('seasons 4-5', slice(3, 5))):
    P = [[st.mean(m(X[(s, h)][cut]) for h in 'ab') for s in (14, 15, 16, 17)] for X in R]; L = [m(R[1][k][cut]) for k in sorted(R[1])]; D = [b - a for a, b in zip(*P)]
    print(f"{name}: old {st.mean(P[0]):.1f}, now {st.mean(P[1]):.1f} ± {se(P[1]):.1f} by pair, ± {se(L):.1f} by league, pairs {[round(x, 1) for x in P[1]]}; change {st.mean(D):+.1f} ± {se(D):.1f}")
for who in ('new', 'classic'):
    for what, f in (('scores', 'pf'), ('allows', 'pa')):
        v = [[sum(r['all'][who][f] for r in X[k][3:]) / sum(r['all'][who]['g'] for r in X[k][3:]) for k in sorted(X)] for X in R]; print(f"{who} {what} a game, seasons 4-5, all its games: old {st.mean(v[0]):.1f}, now {st.mean(v[1]):.1f}")
