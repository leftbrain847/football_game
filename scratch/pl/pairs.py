"""The pairs, with and without the matrix: python3 scratch/pl/pairs.py [results folder]. Only pairs with both leagues at ten seasons count; gap = without less with."""
import glob, json, os, statistics as st, sys
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), sys.argv[1] if len(sys.argv) > 1 else 'results')
L = {}
for f in glob.glob(D + '/*.jsonl'):
    arm, seed = os.path.basename(f)[:-6].rsplit('-', 1)
    L[arm, int(seed)] = [json.loads(x) for x in open(f) if x.strip()]
seeds = [s for s in sorted({s for _, s in L}) if all(len(L.get((a, s), [])) == 10 for a in ('new', 'new_no_matrix'))]
late = lambda r, k: st.mean(k(x) for x in r[7:])
early = lambda r, k: st.mean(k(x) for x in r[:2])
new = lambda x: sum(x['byOrigin'].get(o, [0])[0] for o in ('invented', 'copied')) / sum(v[0] for v in x['byOrigin'].values())
M = {
    'Points a game, seasons 8-10': lambda r: late(r, lambda x: x['ppg']),
    'Climb from seasons 1-2': lambda r: late(r, lambda x: x['ppg']) - early(r, lambda x: x['ppg']),
    'Points a drive, 8-10': lambda r: late(r, lambda x: x['ppd']),
    'Yards a snap, 8-10': lambda r: late(r, lambda x: x['yps']),
    "New plays' share of snaps, 8-10 (%)": lambda r: 100 * late(r, new),
    'Top play share, 8-10 (%)': lambda r: 100 * late(r, lambda x: x['topShare']),
    'Different plays in the league, last summer': lambda r: r[-1]['adapt']['books']['distinct'],
    'Ideas kept over ten seasons': lambda r: sum(x['adapt']['invented'] for x in r),
    'Plays copied over ten seasons': lambda r: sum(x['adapt']['copied'] for x in r),
    'A summer, seconds': lambda r: st.mean(x['summerS'] for x in r),
}
print('pairs:', seeds)
print('| | With the matrix | Without | Without less with (each pair) | ± |\n| --- | --- | --- | --- | --- |')
for n, m in M.items():
    a, b = [m(L['new', s]) for s in seeds], [m(L['new_no_matrix', s]) for s in seeds]
    g = [y - x for x, y in zip(a, b)]
    d = 2 if 'drive' in n or 'Yards' in n else 1
    print(f"| {n} | {st.mean(a):.{d}f} | {st.mean(b):.{d}f} | {st.mean(g):.{d}f} ({', '.join(f'{x:.{d}f}' for x in g)}) | {st.stdev(g) / len(g) ** .5 if len(g) > 1 else float('nan'):.{d}f} |")
