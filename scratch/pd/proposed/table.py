"""python3 table.py: the proposed setup against classic, seeds 14 to 17, one build (8a0030ee)."""
import json,glob,os,statistics as st,sys
H=os.path.dirname(os.path.abspath(__file__));S=['14','15','16','17']
def L(p): return [json.loads(l) for l in open(p)]
R={'proposed':{s:L(glob.glob(f'{H}/results/*_{s}.jsonl')[0]) for s in S},'classic':{s:L(f'{H}/classic/classic-{s}.jsonl') for s in S}}
if all(os.path.exists(f'{H}/shipped/shipped-{s}.jsonl') for s in S): R['shipped']={s:L(f'{H}/shipped/shipped-{s}.jsonl') for s in S}
m=lambda r,k:sum(x[k] for x in r)/len(r)
def new(x): b=x['byOrigin']; return ((b.get('invented') or [0])[0]+(b.get('copied') or [0])[0])/sum(v[0] for v in b.values())
early=lambda r:m(r[:2],'ppg'); late=lambda r:m(r[7:10],'ppg'); climb=lambda r:late(r)-early(r)
for n,x in R.items(): print(n,'| early',round(st.mean(early(x[s]) for s in S),1),'| late',round(st.mean(late(x[s]) for s in S),1),[round(late(x[s])) for s in S],'| climb',round(st.mean(climb(x[s]) for s in S),1),[round(climb(x[s])) for s in S],'| a drive',round(st.mean(m(x[s][7:10],'ppd') for s in S),2),'| new plays',round(st.mean(sum(map(new,x[s][7:10]))/3 for s in S),2),[round(sum(map(new,x[s][7:10]))/3,2) for s in S],'| top',round(st.mean(m(x[s][7:10],'topShare') for s in S),2),'| different plays',[x[s][-1]['adapt']['books']['distinct'] for s in S])
def gap(a,b,f):
  d=[f(R[a][s])-f(R[b][s]) for s in S]; return f'{[round(v,1) for v in d]} {st.mean(d):.1f} ± {st.stdev(d)/2:.1f}'
for a in R:
  if a!='proposed': print(a,'less proposed: climb',gap(a,'proposed',climb),'| late',gap(a,'proposed',late))
