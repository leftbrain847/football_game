"""Averages over the leagues in scratch/nm/plays: python3 scratch/nm/plays_table.py"""
import glob, json, os
d = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'plays')
m = lambda x: sum(x) / len(x)
for f in sorted(glob.glob(d + '/why-*.jsonl')):
    R = [json.loads(l) for l in open(f)]
    for g in ('base', 'new'):
        X = [r for r in R if r['group'] == g]
        if X: print(os.path.basename(f), g, len(X), ' '.join(f"{c['pkg']}@{c['fam']}:{m([r['cells'][i]['epa'] for r in X]):.2f}/{m([r['cells'][i]['yds'] for r in X]):.1f}yd" for i, c in enumerate(X[0]['cells'])))
for f in sorted(glob.glob(d + '/answers-*.jsonl')):
    R = [json.loads(l) for l in open(f)]
    for g in ('base', 'new'):
        X = [r for r in R if r['id'].startswith('base.') == (g == 'base')]
        if X: print(os.path.basename(f), g, len(X), f"usual {m([r['usual'] for r in X]):.2f} / {m([r['usualYds'] for r in X]):.1f} yd; best call found {m([r['best'][0][1] for r in X]):.2f} / {m([r['best'][0][3] for r in X]):.1f} yd")
    for r in R: print('  ', r['id'], r['pkg'], r['usual'], r['best'][0][:3], r['best'][1][:3])
