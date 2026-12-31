import json,collections
for S in (2027,11):
  for y in (1,3,6,8,10):
    d=json.load(open(f'/tmp/deep_{S}/y{y}.json'));T=sum(p['l'][0] for p in d['plays']);f=collections.defaultdict(lambda:[0]*6);b=collections.defaultdict(lambda:[0]*6)
    for p in d['plays']:
      if not p['program']: continue
      r=p['program']['formation']['receivers'];k=f"{r.count('RB')+r.count('FB')}RB {r.count('TE')}TE {p['program']['kind']}"
      for i in range(6): f[k][i]+=p['l'][i]
      X=(p['program'].get('pass') or {}).get('routes',{}).get('X')
      if p['program']['kind']=='pass':
        k2='X dig' if X and X['waypoints'][-1]['dx']<=-9 else 'no X dig'
        for i in range(6): b[k2][i]+=p['l'][i]
    g=lambda f:'  '.join(f"{k}: {100*v[0]/T:.0f}% {v[1]/v[0]:.1f}y {v[5]/100/v[0]:+.2f}" for k,v in sorted(f.items(),key=lambda x:-x[1][0])[:6])
    print(S,y,f"{d['ppg']:.0f} |",g(f),'||',g(b))
