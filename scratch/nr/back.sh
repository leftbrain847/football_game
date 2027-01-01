# back.sh <Classic|New> <shot>
node do.mjs "js:(()=>{for(const b of [...document.querySelectorAll('button')].filter(x=>x.innerText.trim()==='✕'&&x.offsetParent&&x.closest('[role=dialog],.ui-sheet,.sheet')))b.click();return 1})()" wait:700 Design wait:1000
node do.mjs Rules wait:1000 "Open the league’s rules" wait:1200 Coaches wait:800 "$1" wait:800 shot:$2 "Apply from the next game" wait:2500 "js:document.body.innerText.slice(document.body.innerText.indexOf('What they learn from'),document.body.innerText.indexOf('What they learn from')+330)"
