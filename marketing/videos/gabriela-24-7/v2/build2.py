"""Assemble the Gabriela 24/7 reel v2 (9:16): lip-synced clips, a full-width WhatsApp scroll, overlays, captions, audio."""
import json, subprocess, os
D = os.path.dirname(os.path.abspath(__file__))
VO = os.path.join(D, 'vo')
LIB = os.path.join(D, '..', 'swipe-reel', 'assets', 'lib')
S = 1080 / 390  # chat css px -> video px
TOTAL = 28.0
SQ = os.environ.get('SQ') == '1'  # 1:1 from the same takes: Gabriela cropped around her face, overlays from o_sq/
CROP = ',crop=1080:1080:0:330' if SQ else ''
OUTD = 'o_sq' if SQ else 'o'
W, HH = 1080, (1080 if SQ else 1920)
def run(args): subprocess.run(['ffmpeg', '-v', 'error', '-y'] + args, check=True)
def o(n): return os.path.join(D, OUTD, n + '.png')
V = ['-c:v', 'libx264', '-crf', '17', '-pix_fmt', 'yuv420p', '-r', '30', '-an']

# Each segment runs XF longer than its slot: the extra is covered by the transition into the next one.
XF = 0.35
# A 0-3.5: hook, second line at "תנו לי". lsA2 was lip-synced with 0.8s of silence first (the model
# starts late on a clip's first words), so the hook starts at 0.8 in it, and it has real frames after 3.5.
run(['-ss', '0.8', '-i', f'{VO}/lsA2.mp4', '-i', o('hook1'), '-i', o('hook2'), '-filter_complex',
     f"[0:v]fps=30,setpts=PTS-STARTPTS{CROP}[v];"
     "[v][1:v]overlay=enable='lt(t,1.4)'[a];[a][2:v]overlay=enable='gte(t,1.4)'[out]",
     '-map', '[out]', '-t', str(3.5 + XF)] + V + [f'{D}/segA.mp4'])
# B 3.5-8.9: name card, 24/7 at "עשרים וארבע שבע" (7.84 global = 4.34 local).
run(['-i', f'{VO}/lsB.mp4', '-i', o('intro'), '-i', o('intro247'), '-filter_complex',
     f"[0:v]fps=30,tpad=stop_mode=clone:stop_duration=0.5{CROP}[v];"
     "[v][1:v]overlay=enable='lt(t,4.3)'[a];[a][2:v]overlay=enable='gte(t,4.3)'[out]",
     '-map', '[out]', '-t', str(5.4 + XF)] + V + [f'{D}/segB.mp4'])

# C 8.9-21.3: the chat, scrolled. Keyframes (local s, list y in css px).
C0, CLEN = 8.9, 12.4
if SQ:
    VIEW_TOP, VIEW_H = 172, 788  # 285 css px down to the caption band: one card at a time, and a stop for the buttons
    keys = [(0, 0), (2.5, 0), (3.1, 172), (4.4, 172), (4.9, 471), (5.9, 471), (6.4, 769), (7.3, 769), (7.8, 1064), (8.7, 1064), (9.2, 1100), (9.6, 1100), (10.1, 1375), (CLEN, 1375)]
    tap_y = 1064
else:
    VIEW_TOP, VIEW_H, tap_y = 302, 1258, 761
    keys = [(0, 0), (2.5, 0), (3.1, 165), (4.4, 165), (4.9, 463), (5.9, 463), (6.4, 761), (8.7, 761), (9.2, 926), (9.6, 926), (10.1, 1206), (CLEN, 1206)]
expr = str(keys[-1][1] * S)
for (t0, y0), (t1, y1) in reversed(list(zip(keys, keys[1:]))):
    p = f'((t-{t0})/{t1 - t0})'
    expr = f'if(lt(t,{t1}),{y0 * S:.1f}+{(y1 - y0) * S:.1f}*(3*{p}*{p}-2*{p}*{p}*{p}),{expr})'
tap_t, bx, by = 8.1, 224.5 * S, 1181  # "שמרי לי את החיפוש", tapped while the view rests at tap_y
rx, ry = bx - 80, VIEW_TOP + (by - tap_y) * S - 80
run(['-loop', '1', '-framerate', '30', '-i', o('chatbg'),
     '-loop', '1', '-framerate', '30', '-i', f'{D}/c_full.png',
     '-loop', '1', '-framerate', '30', '-i', f'{D}/c_s1.png',
     '-i', o('ben1'), '-i', o('ben2'), '-i', o('ben3'), '-i', o('ring'), '-filter_complex',
     f"[1:v]crop=1080:{VIEW_H}:0:'{expr}'[lst];[2:v]crop=1080:{VIEW_H}:0:0[s1];"
     f"[0:v][lst]overlay=0:{VIEW_TOP}[a];[a][s1]overlay=0:{VIEW_TOP}:enable='lt(t,1.0)'[b];"
     "[b][3:v]overlay=enable='between(t,5.14,5.94)'[c];[c][4:v]overlay=enable='between(t,5.94,6.78)'[d];"
     "[d][5:v]overlay=enable='between(t,6.78,8.1)'[e];"
     f"[e][6:v]overlay={rx:.0f}:{ry:.0f}:enable='between(t,{tap_t},{tap_t + 0.55})'[out]",
     '-map', '[out]', '-t', str(CLEN + XF)] + V + [f'{D}/segC.mp4'])

# E 21.3-25.3: "אתם חולמים על הדירה..." with the AI label.
run(['-i', f'{VO}/lsE.mp4', '-i', o('label'), '-filter_complex', f"[0:v]fps=30,tpad=stop_mode=clone:stop_duration=0.5{CROP}[v];[v][1:v]overlay[out]", '-map', '[out]', '-t', str(4.0 + XF)] + V + [f'{D}/segE.mp4'])
# F 25.3-28.0: end card.
run(['-loop', '1', '-i', o('end'), '-vf', f"scale={W}:{HH},zoompan=z='1+0.0006*on':d=81:s={W}x{HH}:fps=30", '-t', '2.7'] + V + [f'{D}/segF.mp4'])

# Transitions at the cuts, on the original timeline: xfade starts at the cut, so each next segment
# still begins exactly at its slot (3.5, 8.9, 21.3, 25.3) and the voice stays in sync.
cuts = [('fade', 3.5), ('slideup', 8.9), ('slidedown', 21.3), ('fade', 25.3)]
xin = sum((['-i', f'{D}/seg{x}.mp4'] for x in 'ABCEF'), [])
chain, last = '', '0:v'
for i, (kind, at) in enumerate(cuts):
    chain += f"[{last}][{i + 1}:v]xfade=transition={kind}:duration={XF}:offset={at}[x{i}];"
    last = f'x{i}'
run(xin + ['-filter_complex', chain.rstrip(';'), '-map', f'[{last}]', '-t', str(TOTAL)] + V + [f'{D}/body.mp4'])

caps = json.load(open(f'{D}/caps.json'))
inputs, chain, last = ['-i', f'{D}/body.mp4'], '', '0:v'
for i, (_, s, e) in enumerate(caps):
    inputs += ['-i', o(f'cap{i}')]
    chain += f"[{last}][{i + 1}:v]overlay=enable='between(t,{s},{e - 0.04})'[c{i}];"
    last = f'c{i}'
run(inputs + ['-filter_complex', chain.rstrip(';'), '-map', f'[{last}]'] + V + [f'{D}/video_noaudio.mp4'])

sfx = [('sfx-ui-soft-whoosh', 8.9, 0.5), ('sfx-ui-bubble-pop', 9.9, 0.6), ('sfx-ui-bubble-pop', 14.04, 0.45),
       ('sfx-ui-bubble-pop', 14.84, 0.45), ('sfx-ui-bubble-pop', 15.68, 0.45), ('sfx-ui-glass-tap', 17.0, 0.7),
       ('sfx-ui-success-chime', 19.0, 0.45), ('sfx-ui-soft-whoosh', 25.3, 0.5)]
ain = ['-i', f'{D}/video_noaudio.mp4', '-i', f'{VO}/take.mp3', '-i', f'{LIB}/music-viral-dance-pop/track.mp3']
fl = f"[1:a]volume=1.0[vo];[2:a]atrim=0:{TOTAL},volume=0.13,afade=t=out:st={TOTAL - 1.4}:d=1.4[mu];"
mix = '[vo][mu]'
for i, (n, t, vol) in enumerate(sfx):
    ain += ['-i', f'{LIB}/{n}/clip.mp3']
    ms = int(t * 1000)
    fl += f"[{i + 3}:a]adelay={ms}|{ms},volume={vol}[s{i}];"
    mix += f'[s{i}]'
fl += f"{mix}amix=inputs={len(sfx) + 2}:normalize=0:duration=longest,atrim=0:{TOTAL},loudnorm=I=-14:TP=-1.5[a]"
run(ain + ['-filter_complex', fl, '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-shortest', f"{D}/gabriela-247-v2{'-1x1' if SQ else ''}.mp4"])
