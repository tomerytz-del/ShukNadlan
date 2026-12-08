import subprocess, sys
from PIL import Image
mode, geo, W, H, out = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4]), sys.argv[5]
dec = subprocess.Popen(['ffmpeg','-v','error','-i','bg_base.mp4','-vf',geo,'-pix_fmt','rgb24','-f','rawvideo','-'], stdout=subprocess.PIPE)
enc = subprocess.Popen(['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s',f'{W}x{H}','-r','24','-i','-','-i','final_audio.wav',
  '-filter_complex','[1:a]apad[a]','-map','0:v','-map','[a]','-t','59.1667','-c:v','libx264','-crf','18','-preset','medium','-pix_fmt','yuv420p',
  '-c:a','aac','-b:a','192k','-movflags','+faststart',out], stdin=subprocess.PIPE)
n=W*H*3
for i in range(1420):
    buf=dec.stdout.read(n)
    if len(buf)<n: print('short at',i); break
    bg=Image.frombytes('RGB',(W,H),buf).convert('RGBA')
    ov=Image.open(f'gfx/f{mode}/{i:05d}.png').convert('RGBA')
    enc.stdin.write(Image.alpha_composite(bg,ov).convert('RGB').tobytes())
enc.stdin.close(); enc.wait(); dec.kill()
