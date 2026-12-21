#!/usr/bin/env python3
"""stall_check.py lanes.json [--fixture f.json] [--now ISO]. Exit 0 only if every lane is MOVING or DONE."""
import json, subprocess, sys
from datetime import datetime, timezone

def gh(path):
    out = subprocess.run(["env", "-u", "GH_TOKEN", "gh", "api", path], capture_output=True, text=True)
    if out.returncode: raise RuntimeError(out.stderr.strip()[:120])
    return json.loads(out.stdout)

def ts(s): return datetime.fromisoformat(s.replace("Z", "+00:00"))

def main(a):
    cfg = json.load(open(a[0]))
    fx = json.load(open(a[a.index("--fixture") + 1])) if "--fixture" in a else None
    now = ts(a[a.index("--now") + 1]) if "--now" in a else datetime.now(timezone.utc)
    age = lambda s: int((now - ts(s)).total_seconds() // 60)
    bad = 0
    for L in cfg["lanes"]:
        try:
            r = L["repo"]
            pulls = fx[r]["pulls"] if fx else gh(f"repos/{r}/pulls?state=all&sort=updated&direction=desc&per_page=100")
            mine = [p for p in pulls if p["head"]["ref"].startswith(L["prefix"]) or p["number"] in L.get("prs", [])]
            held, moving = [], False
            for p in [p for p in mine if p["state"] == "open"]:
                sha = p["head"]["sha"]
                runs = fx[r]["runs"].get(sha, []) if fx else gh(f"repos/{r}/actions/runs?head_sha={sha}")["workflow_runs"]
                pushed = fx[r]["pushed"][sha] if fx else gh(f"repos/{r}/commits/{sha}")["commit"]["committer"]["date"]
                if not runs: ci = "no CI"
                elif any(x["status"] != "completed" for x in runs): ci = "running"
                elif all(x["conclusion"] in ("success", "skipped") for x in runs): ci = "green"
                else: ci = "red"
                if ci == "running" or age(pushed) < cfg["held_min"]: moving = True
                else: held.append(f"#{p['number']} {ci}, untouched {age(pushed)} min")
            last = min([age(p["merged_at"] or p["updated_at"]) for p in mine], default=None)
            if held and not moving: v = "HELD   " + "; ".join(held)
            elif moving or held: v = "MOVING " + "; ".join(held)
            elif L.get("done"): v = "DONE"
            elif last is None or last > cfg["quiet_min"]: v = f"QUIET  no open PR, last activity {last} min ago, not marked done"
            else: v = "MOVING"
        except Exception as e:
            v = f"UNKNOWN check failed: {e}"
        bad += v.split()[0] in ("HELD", "QUIET", "UNKNOWN")
        print(f"{L['lane']:<4}{v}")
    print("STALLED: act on every HELD, QUIET and UNKNOWN lane now." if bad else "ok: every lane is moving or done.")
    return 1 if bad else 0

if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
