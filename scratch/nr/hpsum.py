import json,re
R=[]
for l in open('hp.log'):
    if not l.startswith('{'): continue
    d=json.loads(l); R.append((d['league'],d['out']))
print({k:v for k,v in json.loads(open('hp.log').readline()).items() if k!='out'})
def s(rows,name):
    for lab,f in (('worse',lambda e:e<0),('0-.1',lambda e:0<=e<.1),('>=.1',lambda e:e>=.1)):
        x=[r for r in rows if f(r[0])]
        if x: print(name,lab,len(x),*['kept %.3f snaps %.0f |'%(sum(r[i][0] for r in x)/len(x),sum(r[i][1] for r in x)/len(x)) for i in (1,2,3)])
    print(name,'all snaps',*['%.0f'%(sum(r[i][1] for r in rows)/len(rows)) for i in (1,2,3)])
for l,o in R: s(o,l)
s([r for _,o in R for r in o],'ALL')
