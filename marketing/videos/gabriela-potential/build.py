"""הפסקול של "גבריאלה תמצא": קריינות, צלילים ומוזיקה -> mix.wav בתיקיית העבודה.

python3 -I build.py <תיקיית עבודה> [מהירות, ברירת מחדל 1.15]
הקבצים שצריך בתיקיית העבודה: README.md. דורש numpy, scipy ו-ffmpeg.
הזמנים כתובים ביחידות של stage.html, שנבנה לקול במהירות 1.25; ‏K ממיר לשניות.
"""
import subprocess,sys,wave
import numpy as np
from scipy.signal import fftconvolve
DIR=sys.argv[1];SPEED=float(sys.argv[2]) if len(sys.argv)>2 else 1.15
K=1.25/SPEED;sr=48000;D=26.68*K
def rd(f,flt=''):
    return np.frombuffer(subprocess.run(f'ffmpeg -v error {flt[0] if flt else ""} -i {DIR}/{f} {flt[1] if flt else ""} -ac 1 -ar 48000 -f f32le -'.split(),capture_output=True).stdout,np.float32).astype(float)
a=np.zeros(int(D*sr))
def add(t,y):
    i=int(t*K*sr);y=y[:len(a)-i];a[i:i+len(y)]+=y
prev=0
for n,s,e,at in(
    # הקלטה, התחלה וסוף בהקלטה (שניות), והזמן בסרטון (ביחידות של stage.html)
    ('voice-hook',.05,1.62,.1),
    ('voice-chat',1.9,3.1,1.45),
    ('voice-chat',4.5,8.0,2.68),
    ('voice-story',0,1.78,5.53),
    ('voice-story',2.15,3.25,6.95),
    ('voice-story',3.54,4.67,8.19),
    ('voice-story',5.03,7.3,9.5),
    ('voice-dont-give-up',8.47,9.5,11.87),
    ('voice-visualize',0,4.12,12.8),
    ('voice-story',8.08,11.1,16.65),
    ('voice-story',11.48,14.24,19.08),
    ('voice-end',0,5.0,21.5)):
    y=rd(n+'.mp3',(f'-ss {s} -t {e-s}',f'-af atempo={SPEED}'))
    f=int(.015*sr);y[:f]*=np.linspace(0,1,f);y[-f:]*=np.linspace(1,0,f)
    act=y[np.abs(y)>.01];y=np.tanh(y*10**(-17/20)/np.sqrt((act**2).mean())*1.1)/1.1
    print(n,'start',at,'end',round(at+len(y)/sr/K,2),'overlap!' if at<prev-.03 else '');prev=at+len(y)/sr/K;add(at,y)
def load(n):
    y=rd(n+'.mp3');i=np.argmax(np.abs(y)>.03*np.abs(y).max());y=y[max(0,i-100):]
    m=max(np.sqrt(np.convolve(y**2,np.ones(4800)/4800,'same')));return y*(10**(-15/20)/m)
def cut(y,s):
    y=y[:int(s*sr)].copy();f=min(len(y),int(.25*sr));y[-f:]*=np.linspace(1,0,f);return y
ok,no=load('sfx-correct'),load('sfx-wrong');ok2=np.interp(np.arange(0,len(ok)-1,2**(3/12)),np.arange(len(ok)),ok)
T=lambda d:np.arange(int(d*sr))/sr
def pop(f=700):t=T(.1);return .22*np.sin(2*np.pi*(f*t+1500*t*t))*np.exp(-t*35)
r=np.random.default_rng(1)
def wh(d,g=.12):t=T(d);return g*3*np.convolve(r.normal(size=len(t)),np.ones(24)/24,'same')*np.sin(np.pi*t/d)**2
for i in range(6):add(.07+i*.17,pop(600+70*i)*.6)
for x in(1.3,2.5,5.1,16.55,21.3):add(x,wh(.25,.08))
add(2.9,pop());add(3.88,pop(900));add(7.7,cut(ok,.9));add(9.0,cut(ok2,.9));add(11.15,cut(no,.75));add(11.75,wh(.22,.07));add(14.17,pop(500));add(14.4,wh(1.2,.06))
for i in range(3):add(20.1+i*.16,pop(700+150*i)*.8)
t=T(3);add(14.4,sum(.055*np.sin(2*np.pi*f*t)*np.clip((t-i*.16)/.04,0,1)*np.exp(-np.clip(t-i*.16,0,9)*1.4)*np.clip((3-t)/.6,0,1) for i,f in enumerate((261.6,392,523.3,659.3,784,1046.5))))

# --- מוזיקה: מתחת לקול, שותקת ב"אבל הדירה מכוערת?" וחוזרת כשהדירה משתנה ---
N=len(a);v=np.clip(a,-.98,.98);m=rd('music.wav');i=np.argmax(np.abs(m)>.05*np.abs(m).max());m=m[i:];B=int(4*60/124*sr);X=int(.03*sr);f=np.linspace(0,1,X);h=m[:10*B+X].copy();u=m[8*B:].copy();h[-X:]*=1-f;u[:X]*=f;z=np.zeros(10*B+len(u));z[:len(h)]+=h;z[10*B:]+=u;m=z;m=np.pad(m,(0,max(0,N-len(m))))[:N]
print('music lead trimmed',round(i/sr,2));rm=lambda x:np.sqrt((x**2).mean())
W=int(3*sr);s=np.sqrt(np.maximum(0,fftconvolve(m**2,np.ones(W)/W,'same'))/np.maximum(fftconvolve(np.ones(N),np.ones(W)/W,'same'),.1));m=m/np.maximum(s,rm(m)*.3)*10**(-21/20)
w=int(.05*sr);env=np.sqrt(np.maximum(0,fftconvolve(v**2,np.ones(w)/w,'same')))
on=(env>.03).astype(float);k=int(.18*sr);duck=fftconvolve(on,np.ones(k)/k,'same');g=10**(-9*duck/20)
t=np.arange(N)/sr
# עצירה ב"אבל הדירה מכוערת", חזרה בחשיפה
g*=np.interp(t,np.array([0,9.4,9.47,11.75,11.9,14.35,14.41,25.6,26.5])*K,[1,1,0,0,.45,.45,.8,.68,0])
x=v+m*g
for a,b in((2.7,5.4),(5.6,6.8),(12.9,16),(16.7,18.9),(19.1,21.2),(21.6,25.4)):
    s=slice(int(a*K*sr),int(b*K*sr));print(a,'voice-music dB',round(20*np.log10(rm(v[s])/rm((m*g)[s])),1))
x/=max(1,np.abs(x).max()/.98)
f=wave.open(f'{DIR}/mix.wav','wb');f.setparams((1,2,sr,0,'NONE',''));f.writeframes((x*32767).astype('<i2').tobytes());f.close()
