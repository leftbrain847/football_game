set -x
node host.mjs $PWD/profB & 
sleep 6
node do.mjs "Skip for now" wait:800 League wait:800 "New franchise" wait:800 "Take over a team" wait:1500 "css:.pick-list button" wait:800 "css:.fr-starts button" wait:6000 "Open the rules" wait:1200 Rulebook "has:Today's 5 min" wait:400 "Review 1 change" wait:800 Confirm wait:1500 "css:button[aria-label*=ack]" wait:1500 "Start the season" wait:4000 "Got it" "Staff answers" wait:500 shot:w0.png
node seasons.mjs 1 wA
bash back.sh New w1.png; node seasons.mjs 0 wsw1
node seasons.mjs 3 wB
bash back.sh Classic w2.png; node seasons.mjs 0 wsw2
node seasons.mjs 2 wC
bash back.sh New w3.png; node seasons.mjs 0 wsw3
node seasons.mjs 1 wD
node do.mjs wait:1000 text:1500 shot:w4.png
