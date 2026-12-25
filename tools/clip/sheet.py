"""Contact sheet of a folder of frames (tools/clip/shoot.mjs): sheet.py <dir> <out.png> [cols] [crop WxH from centre]."""
import sys, glob, os
from PIL import Image, ImageDraw
d, out = sys.argv[1], sys.argv[2]
cols = int(sys.argv[3]) if len(sys.argv) > 3 else 4
crop = tuple(map(int, sys.argv[4].split('x'))) if len(sys.argv) > 4 else None
files = sorted(glob.glob(os.path.join(d, 't*.png')))
ims = []
for f in files:
    im = Image.open(f).convert('RGB')
    if crop:
        w, h = im.size
        im = im.crop(((w - crop[0]) // 2, (h - crop[1]) // 2, (w + crop[0]) // 2, (h + crop[1]) // 2))
    ImageDraw.Draw(im).text((6, 4), os.path.basename(f)[1:-4], fill=(255, 255, 0))
    ims.append(im)
w, h = ims[0].size
rows = (len(ims) + cols - 1) // cols
sheet = Image.new('RGB', (w * cols, h * rows))
for i, im in enumerate(ims):
    sheet.paste(im, ((i % cols) * w, (i // cols) * h))
sheet.save(out)
