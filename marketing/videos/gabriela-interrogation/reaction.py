# replaces the detective's line ("אני בדיוק מחפש דירה...") with a push-in on Gabriela from the
# un-lipsynced source: the lipsync model had animated HER mouth on HIS line (two-shot, it picked her face)
import subprocess
from PIL import Image
W,H=720,1280; A,B=1180,1228; OFF=1119; ZIN,ZOUT=8,7; Z=1.65; FX,FY=575,520
def eio(x):
    x=max(0,min(1,x)); return 4*x*x*x if x<.5 else 1-((-2*x+2)**3)/2
src=subprocess.Popen(['ffmpeg','-v','error','-i','ls2/ls10_B2_both.mp4','-f','rawvideo','-pix_fmt','rgb24','-'],stdout=subprocess.PIPE)
orig=[src.stdout.read(W*H*3) for _ in range(193)]
dec=subprocess.Popen(['ffmpeg','-v','error','-i','gabriela_tight.mp4','-f','rawvideo','-pix_fmt','rgb24','-'],stdout=subprocess.PIPE)
enc=subprocess.Popen(['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s',f'{W}x{H}','-r','24','-i','-','-i','gabriela_tight.mp4',
  '-map','0:v','-map','1:a','-c:v','libx264','-crf','12','-preset','fast','-pix_fmt','yuv420p','-c:a','copy','gabriela_tight_v2.mp4'],stdin=subprocess.PIPE)
n=0
while True:
    b=dec.stdout.read(W*H*3)
    if len(b)<W*H*3: break
    if A<=n<B:
        k=min(eio((n-A)/ZIN), 1-eio((n-(B-ZOUT))/ZOUT))
        z=1+(Z-1)*k; cw,ch=W/z,H/z
        x0=min(max(FX-cw/2,0),W-cw); y0=min(max(FY-ch*0.42,0),H-ch)
        im=Image.frombytes('RGB',(W,H),orig[n-OFF]).resize((W,H),Image.LANCZOS,box=(x0,y0,x0+cw,y0+ch))
        b=im.tobytes()
    enc.stdin.write(b); n+=1
enc.stdin.close(); enc.wait(); print('frames',n)
