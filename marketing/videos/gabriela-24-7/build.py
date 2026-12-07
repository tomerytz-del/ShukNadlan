"""Assemble the Gabriela reel (9:16) from lip-synced clips, chat frames, overlays, captions and audio."""
import json, subprocess, os
D = os.path.dirname(os.path.abspath(__file__))
G = os.path.join(D, '..', 'gvo')
LIB = os.path.join(D, '..', 'swipe-reel', 'assets', 'lib')
FPS = 30
def run(args): subprocess.run(['ffmpeg', '-v', 'error', '-y'] + args, check=True)
def o(n): return os.path.join(D, 'o', n + '.png')

V = ['-c:v', 'libx264', '-crf', '17', '-pix_fmt', 'yuv420p', '-r', str(FPS), '-an']

# A: hook 0-4.4 with headline stages.
run(['-i', f'{G}/lsA.mp4', '-i', o('hook1'), '-i', o('hook2'), '-i', o('hook3'), '-filter_complex',
     "[0:v]trim=0:4.4,setpts=PTS-STARTPTS,fps=30[v];"
     "[v][1:v]overlay=enable='lt(t,1.1)'[a];[a][2:v]overlay=enable='between(t,1.1,2.8)'[b];[b][3:v]overlay=enable='gte(t,2.8)'[out]",
     '-map', '[out]', '-t', '4.4'] + V + [f'{D}/segA.mp4'])
# B: intro 3.5s with name card.
run(['-i', f'{G}/lsB.mp4', '-i', o('intro'), '-filter_complex', "[0:v]fps=30[v];[v][1:v]overlay[out]", '-map', '[out]', '-t', '3.5'] + V + [f'{D}/segB.mp4'])
# Chat: 7.9-17.78 as a slideshow of whole frames.
chat = [('p_chat_s2', 7.9, 10.4), ('p_chat_s3', 10.4, 11.04), ('p_chat_s4', 11.04, 12.56), ('p_chat_s6', 12.56, 13.68),
        ('p_tap', 13.68, 14.3), ('p_chat2_s2', 14.3, 15.5), ('p_chat2_s4', 15.5, 17.78)]
with open(f'{D}/chat.txt', 'w') as f:
    for n, s, e in chat: f.write(f"file '{o(n)}'\nduration {e - s:.3f}\n")
    f.write(f"file '{o(chat[-1][0])}'\n")
run(['-f', 'concat', '-safe', '0', '-i', f'{D}/chat.txt', '-vf', 'fps=30,format=yuv420p', '-t', f'{17.78 - 7.9:.3f}'] + V + [f'{D}/segC.mp4'])
# E: invitation 17.78-20.57 with the AI label.
run(['-i', f'{G}/lsE.mp4', '-i', o('label'), '-filter_complex', "[0:v]fps=30[v];[v][1:v]overlay[out]", '-map', '[out]', '-t', '2.79'] + V + [f'{D}/segE.mp4'])
# End card 2.6s with a gentle push-in.
run(['-loop', '1', '-i', o('end'), '-vf', "scale=1080:1920,zoompan=z='1+0.0006*on':d=78:s=1080x1920:fps=30", '-t', '2.6'] + V + [f'{D}/segF.mp4'])

with open(f'{D}/segs.txt', 'w') as f:
    for s in 'ABCEF': f.write(f"file '{D}/seg{s}.mp4'\n")
run(['-f', 'concat', '-safe', '0', '-i', f'{D}/segs.txt', '-c', 'copy', f'{D}/body.mp4'])

# Captions on the whole timeline.
caps = json.load(open(f'{D}/caps.json'))
inputs, chain, last = ['-i', f'{D}/body.mp4'], '', '0:v'
for i, (_, s, e) in enumerate(caps):
    inputs += ['-i', o(f'cap{i}')]
    chain += f"[{last}][{i + 1}:v]overlay=enable='between(t,{s},{min(e, 20.57)})'[c{i}];"
    last = f'c{i}'
run(inputs + ['-filter_complex', chain.rstrip(';'), '-map', f'[{last}]'] + V + [f'{D}/video_noaudio.mp4'])

# Audio: the voice take from 0, music under it, a few soft UI sounds on the chat.
sfx = [('sfx-ui-soft-whoosh', 7.9, 0.5), ('sfx-ui-bubble-pop', 10.4, 0.6), ('sfx-ui-bubble-pop', 11.04, 0.6),
       ('sfx-ui-bubble-pop', 12.56, 0.5), ('sfx-ui-glass-tap', 13.68, 0.7), ('sfx-ui-success-chime', 15.5, 0.45),
       ('sfx-ui-soft-whoosh', 20.57, 0.5)]
ain = ['-i', f'{D}/video_noaudio.mp4', '-i', f'{G}/take.mp3', '-i', f'{LIB}/music-viral-dance-pop/track.mp3']
fl = "[1:a]volume=1.0[vo];[2:a]atrim=0:23.2,volume=0.13,afade=t=out:st=21.8:d=1.4[mu];"
mix = '[vo][mu]'
for i, (n, t, vol) in enumerate(sfx):
    ain += ['-i', f'{LIB}/{n}/clip.mp3']
    ms = int(t * 1000)
    fl += f"[{i + 3}:a]adelay={ms}|{ms},volume={vol}[s{i}];"
    mix += f'[s{i}]'
fl += f"{mix}amix=inputs={len(sfx) + 2}:normalize=0:duration=longest,atrim=0:23.17,loudnorm=I=-14:TP=-1.5[a]"
run(ain + ['-filter_complex', fl, '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-shortest', f'{D}/gabriela-916.mp4'])
