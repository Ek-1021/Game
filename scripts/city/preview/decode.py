import sys
from PIL import Image
im=Image.open(sys.argv[1]).convert('RGBA'); 
if len(sys.argv)>2: m=int(sys.argv[2]); 
else: m=1e9
if im.width>m: im=im.resize((m,round(im.height*m/im.width)),Image.LANCZOS)
sys.stdout.buffer.write(im.width.to_bytes(4,'little')+im.height.to_bytes(4,'little')+im.tobytes())
