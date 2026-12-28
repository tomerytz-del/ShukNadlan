#!/usr/bin/env python3
"""ציר הזמן והפסקול. הקלט: g.mp3 (גבריאלה), a.mp3 ו-a2..a4.mp3 (הסוכן), g3/g4.mp3 (גבריאלה), n.mp3 (הקריין), music.mp3 בתיקיית העבודה.
   python3 -I build.py <work>  ->  timeline.json, voice.wav, mix.wav"""
import json, os, subprocess, sys
import numpy as np
W = sys.argv[1]; SR = 48000
TEMPO = {'n': 1.08, 'a': 1.2, 'g': 1.16}
# id, קול, התחלה וסוף בהקלטה, שתיקה לפני, טקסט, פעולה על המסך
L = [
 ('n1','n',0.00,3.00,.15,'נמאס לכם להקליד?|פשוט דברו עם גבריאלה!'),
 ('g1','g',0.00,2.55,.95,'היי, כאן גבריאלה.|מה לבדוק?'),
 ('a1','a2',0.00,4.20,.18,'תוסיפי לקוחה חדשה:|דנה כהן,|4 חדרים בעפולה'),
 ('g2','g',4.10,7.25,.18,'לשמור את דנה כהן,|4 חדרים בעפולה?'),
 ('a2','a',4.55,5.00,.12,'כן'),
 ('g3','g',8.30,9.00,.15,'נשמר!'),
 ('a3','a2',6.32,8.72,.45,'איזה נכסים מתאימים|יש לה ביד2?'),
 ('g4','g',10.28,13.48,.22,'יש 3 מודעות מתאימות.|שמתי לך על המסך'),
 ('a4','a',8.70,10.12,.55,'העליתי לך קובץ נכסים'),
 ('g5','g',14.47,17.95,.25,'קיבלתי. 12 נכסים בקובץ.|לשמור?'),
 ('a5','a',11.06,13.18,.14,'כן, והנה גם קובץ לקוחות'),
 ('g6','g',18.85,21.55,.25,'ו-20 לקוחות.|לשמור גם אותם?'),
 ('a6','a',14.05,15.04,.12,'כן, תשמרי'),
 ('g7','g',22.38,23.40,.18,'הכול נשמר'),
 ('a9','a3',0.00,3.30,.35,'ואיזה לקוחות מהמאגר|מתאימים לדירה בהרצל?'),
 ('g10','g3',0.00,3.14,.2,'מצאתי 3 לקוחות|מתאימים. הם על המסך'),
 ('a10','a4',0.00,3.38,.35,'תבני לדנה מיניסייט,|עם כל הנכסים המתאימים'),
 ('g11','g4',0.00,1.78,.18,'לפתוח לדנה|מיניסייט?'),
 ('a11','a',4.55,5.00,.12,'כן'),
 ('g12','g4',3.56,6.25,.18,'המיניסייט מוכן.|נשאר רק לשלוח לה'),
 ('a7','a',16.05,18.27,.45,'תקבעי לי פגישה עם דנה,|מחר ב-10:00'),
 ('g8','g',24.34,26.80,.18,'לקבוע לדנה פגישה,|מחר ב-10:00?'),
 ('a8','a',19.09,20.15,.12,'כן, תודה!'),
 ('g9','g',27.50,29.38,.18,'נקבע.|זה כבר ביומן'),
 ('n2','n',4.00,8.58,.55,'לקוחות, נכסים, קבצים ופגישות.|הכול בשיחה אחת'),
 ('n3','n',9.52,13.08,.30,'דברו עם גבריאלה|ב-CRM של שוק הנדל״ן'),
]
def pcm(args):
    raw = subprocess.run(['ffmpeg','-v','error',*args,'-ac','1','-ar',str(SR),'-f','f32le','-'],stdout=subprocess.PIPE,check=True).stdout
    return np.frombuffer(raw, np.float32).copy()
t, clips, tl = 0, [], []
for id_, v, s, e, gap, text in L:
    x = pcm(['-ss',str(s),'-to',str(e),'-i',f'{W}/{v}.mp3','-af',f'highpass=f=70,atempo={TEMPO[v[0]]},loudnorm=I=-16:TP=-2:LRA=7' if e-s > 2.9 else f'highpass=f=70,atempo={TEMPO[v[0]]}'])
    act = np.abs(x) > .02
    x *= 10**(-18.5/20) / (np.sqrt(np.mean(x[act]**2)) + 1e-9) * 1.15
    f = int(.012*SR); x[:f] *= np.linspace(0,1,f); x[-f:] *= np.linspace(1,0,f)
    t += gap; clips.append((t, x))
    n = int(SR/30); env = [round(float(np.sqrt(np.mean(x[i:i+n]**2)))*6, 3) for i in range(0, len(x), n)]
    tl.append(dict(id=id_, v=v[0], t=round(t,3), d=round(len(x)/SR,3), text=text, env=env)); t += len(x)/SR
total = round(t + 1.3, 2)
voice = np.zeros(int(total*SR)+SR, np.float32)
for at, x in clips: i = int(at*SR); voice[i:i+len(x)] += x
at = {c['id']: c for c in tl}; end = lambda i: at[i]['t'] + at[i]['d']
fx = np.zeros_like(voice)
def tone(when, freqs, dur, vol, step=.07):
    for k, f in enumerate(freqs):
        n = int(dur*SR); x = np.arange(n)/SR; w = np.sin(2*np.pi*f*x)*np.exp(-x*9/dur*.7)*np.minimum(1, x/.004)
        i = int((when+k*step)*SR); fx[i:i+n] += (w*vol).astype(np.float32)
marks = dict(tap=round(end('n1')+.12,3), client=round(at['g3']['t']+.1,3), ads=round(at['g4']['t']+.25,3), file1=round(at['a4']['t']+.1,3), props=round(at['a5']['t']+.35,3),
             file2=round(at['a5']['t']+.9,3), people=round(at['g7']['t']+.15,3), match=round(at['g10']['t']+.2,3), site=round(at['g12']['t']+.15,3), meet=round(at['g9']['t']+.15,3), end=round(at['n2']['t'],3), logo=round(at['n3']['t']-.1,3))
for k in ('client','props','people','match','site','meet'): tone(marks[k], [880, 1318.5], .35, .10)
for k in range(3): tone(marks['ads']+k*.16, [740+k*110], .16, .07)
for k in ('file1','file2'): tone(marks[k]+.32, [520, 660], .18, .07, .05)
tone(marks['tap'], [620], .12, .09); tone(marks['logo'], [523.3, 659.3, 784, 1046.5], .8, .06, .08)
m = pcm(['-stream_loop','-1','-i',f'{W}/music.mp3','-t',str(total+1)])[:len(voice)]
m = np.pad(m, (0, len(voice)-len(m))); m *= 10**(-20/20)/(np.sqrt(np.mean(m**2))+1e-9)
lvl = np.convolve((np.abs(voice) > .01).astype(np.float32)[::480], np.ones(35)/35, 'same')
duck = np.interp(np.arange(len(voice)), np.arange(len(lvl))*480, 1 - .68*np.clip(lvl*1.6, 0, 1))
n = int(total*SR); fade = np.ones(len(voice)); f = int(1.1*SR); fade[n-f:n] = np.linspace(1,0,f); fade[n:] = 0
mix = (voice + fx + m*duck*fade)[:n]
import wave
for name, x in (('voice', voice[:n]), ('mix', mix)):
    with wave.open(f'{W}/{name}.wav','wb') as w: w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((np.clip(x,-.98,.98)*32767).astype('<i2').tobytes())
db = lambda x: 20*np.log10(np.sqrt(np.mean(x**2))+1e-9); on = np.abs(voice[:n]) > .02
json.dump(dict(total=total, lines=tl, marks=marks), open(f'{W}/timeline.json','w'), ensure_ascii=False)
print('total', total, marks); print('voice vs music under voice: %.1f dB' % (db(voice[:n][on]) - db((m*duck*fade)[:n][on])))
