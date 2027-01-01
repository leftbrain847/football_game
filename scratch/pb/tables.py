"""Lane PB's tables: python3 -I scratch/pb/tables.py <run folders> [NM's results folder]. Margins by pair, and what each half's books hold after five seasons."""
import glob, gzip, json, os, statistics as st, sys
runs, nm = sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else None
se = lambda x: st.stdev(x) / len(x) ** .5 if len(x) > 1 else float('nan')
def season(p): return [json.loads(l) for l in open(p) if l.strip()]
def margin(L): g = sum(r['cross']['g'] for r in L); return sum(r['cross']['pf'] - r['cross']['pa'] for r in L) / g
for kind in ('mix', 'mix_evolve', 'mix_c2', 'mix_c15'):
    M = {}
    for d in glob.glob(f'{runs}/{kind}_[ab]-*/seasons.jsonl'): a, s = d.split('/')[-2].rsplit('-', 1); M[('PB', int(s), a[-1])] = season(d)
    for d in glob.glob(f'{nm}/{kind}_[ab]-*.jsonl') if nm else []: a, s = os.path.basename(d)[:-6].rsplit('-', 1); M[('NM', int(s), a[-1])] = season(d)
    M = {k: v for k, v in M.items() if len(v) == 5}
    for who in (('PB',), ('NM',), ('PB', 'NM')):
        ss = sorted({(w, s) for w, s, _ in M if w in who and all((w, s, h) in M for h in 'ab')})
        if not ss: continue
        pairs = [st.mean(margin(M[(w, s, h)]) for h in 'ab') for w, s in ss]; leagues = [margin(M[(w, s, h)]) for w, s in ss for h in 'ab']
        early = [st.mean(margin(M[(w, s, h)][:2]) for h in 'ab') for w, s in ss]; late = [st.mean(margin(M[(w, s, h)][3:]) for h in 'ab') for w, s in ss]
        L = [M[(w, s, h)] for w, s in ss for h in 'ab']
        print(f"{kind} {'+'.join(who)}: {len(ss)} pairs, margin {st.mean(pairs):.2f} ± {se(pairs):.2f} by pair, ± {se(leagues):.2f} by league {[(s, round(p, 1)) for (w, s), p in zip(ss, pairs)]}; seasons 1-2 {st.mean(early):.1f} ± {se(early):.1f}, 4-5 {st.mean(late):.1f} ± {se(late):.1f} by pair, ± {se([margin(l[3:]) for l in L]):.1f} by league {[round(x, 1) for x in late]}; "
              f"points a game y1-2 {st.mean(r['ppg'] for l in L for r in l[:2]):.1f}, y4-5 {st.mean(r['ppg'] for l in L for r in l[3:]):.1f}; new plays' share of snaps in y5 {st.mean(l[4]['newShare'] for l in L):.0%}")
    rows = []
    for d in sorted(glob.glob(f'{runs}/{kind}_[ab]-*/world.json.gz')):
        a = d.split('/')[-2]; half = 0 if a.split('-')[0].endswith('_a') else 1
        S = json.load(gzip.open(d))['world']['adapt']['staffs']; ids = sorted(S); one = {}
        for name, who in (('new', [t for i, t in enumerate(ids) if i % 2 == half]), ('classic', [t for i, t in enumerate(ids) if i % 2 != half])):
            books = [{e['program']['id'] for e in S[t]['book'] if not e['program']['id'].startswith('base.')} for t in who]
            own = [sum(p.rsplit('.', 2)[0] == t for p in b) for t, b in zip(who, books)]
            one[name] = (len(set().union(*books)), st.mean(map(len, books)), st.mean(own))
        rows.append(one)
    if not rows: continue
    for name in ('new', 'classic'): print(f"  {kind} {name}'s six teams after 5 seasons: {st.mean(r[name][0] for r in rows):.1f} different new plays in their books, {st.mean(r[name][1] for r in rows):.1f} a team, {st.mean(r[name][2] for r in rows):.1f} of them its own")
    diff = [r['new'][0] - r['classic'][0] for r in rows]; print(f"  {kind} new less classic, different plays: {st.mean(diff):.1f} ± {se(diff):.1f} {diff}")
