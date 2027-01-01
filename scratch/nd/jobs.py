import sys,subprocess
from concurrent.futures import ThreadPoolExecutor
part,seasons=sys.argv[2],sys.argv[3]
def go(l):
    s,f,j,t=l.split()[:4]; r=subprocess.run(['node',sys.argv[4] if len(sys.argv)>4 else '/tmp/nd/half.mjs',f'/tmp/nd/aged-{s}',seasons,part,f,j,t],capture_output=True,text=True)
    if r.returncode: print(l,r.stderr[-800:],flush=True)
with ThreadPoolExecutor(2) as e: list(e.map(go,[l for l in open(sys.argv[1]) if l.strip()]))
print('finished')
