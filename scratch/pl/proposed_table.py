"""The proposed setup against classic (both on 8a0030ee) and new as it shipped on bfdfd717: python3 scratch/pl/proposed_table.py. compare/ holds the other lanes' lines: NM's classic and new, NX's new, PD's proposed 14 to 17."""
import json, os, statistics as st
H = os.path.dirname(os.path.abspath(__file__)); C = H + '/compare/'
rd = lambda f: [json.loads(x) for x in open(f) if x.strip()]
share = lambda x: 100 * sum(x['byOrigin'].get(o, [0])[0] for o in ('invented', 'copied')) / sum(v[0] for v in x['byOrigin'].values())
def read(L):
    assert len(L) == 10 and [x['y'] for x in L] == list(range(1, 11))
    return dict(early=st.mean(x['ppg'] for x in L[:2]), late=st.mean(x['ppg'] for x in L[7:]), share=st.mean(share(x) for x in L[7:]), plays=L[-1]['adapt']['books']['distinct'])
def nx(seed):
    L = sorted((x for x in rd(C + 'nx.jsonl') if x['arm'] == 'new' and int(x['seed']) == seed), key=lambda x: int(x['season']))
    assert len(L) == 10
    p = [float(x['points']) for x in L]; s = [float(x['new_share']) for x in L]
    return dict(early=st.mean(p[:2]), late=st.mean(p[7:]), share=(100 if max(s) <= 1 else 1) * st.mean(s[7:]), plays=int(float(L[-1]['different_plays'])))
A, B = [11, 12, 13, 2027], [14, 15, 16, 17]
prop = {s: read(rd(f'{H}/results/proposed-{s}.jsonl')) for s in A} | {s: read(rd(f'{C}pd_c1_p1_proposed_{s}.jsonl')) for s in B}
cls = {s: read(rd(f'{C}results_classic_8a0030ee__control-{s}.jsonl')) for s in A + B}
new = {s: nx(s) for s in A} | {s: read(rd(f'{C}results_eight_bfdfd717__new-{s}.jsonl')) for s in B}
for v in (prop, cls, new):
    for r in v.values(): r['climb'] = r['late'] - r['early']
se = lambda g: st.stdev(g) / len(g) ** .5
for name, seeds in (('My four', A), ("PD's four", B), ('All eight', A + B)):
    print('\n' + name, seeds)
    for lab, D in (('Classic', cls), ('New as shipped (bfdfd717)', new), ('Proposed', prop)):
        print(f"  {lab:27}", *(f"{k} {st.mean(D[s][k] for s in seeds):5.1f} ({', '.join(f'{D[s][k]:.0f}' for s in seeds)})" for k in ('early', 'late', 'climb', 'share', 'plays')))
    for lab, D in (('classic less proposed', cls), ('proposed less new shipped', None)):
        for k in ('climb', 'late', 'share', 'plays'):
            g = [D[s][k] - prop[s][k] for s in seeds] if D else [prop[s][k] - new[s][k] for s in seeds]
            print(f"    {lab} {k}: {st.mean(g):.1f} ± {se(g):.1f} ({', '.join(f'{x:.0f}' for x in g)})")
