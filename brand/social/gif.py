# Turns the PNG frames render.mjs leaves behind into looping GIFs in brand/assets/social.
# python3 brand/social/gif.py <frames dir>
import sys, pathlib
from PIL import Image
frames, out = pathlib.Path(sys.argv[1]), pathlib.Path(__file__).resolve().parents[1] / 'assets/social'
for d in sorted(p for p in frames.iterdir() if p.is_dir()):
    imgs = [Image.open(f).convert('RGB') for f in sorted(d.glob('*.png'))]
    pal = imgs[len(imgs) // 2].quantize(colors=64, method=Image.Quantize.MEDIANCUT)
    q = [i.quantize(palette=pal, dither=Image.Dither.NONE) for i in imgs]
    q[0].save(out / f'flame-{d.name}.gif', save_all=True, append_images=q[1:], duration=40, loop=0, optimize=True, disposal=1)
    print(d.name, len(q), 'frames')
