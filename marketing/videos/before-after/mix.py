#!/usr/bin/env python3
"""Mixes the audio for the before/after reel onto a rendered silent video.

Usage: python3 mix.py video_916.mp4 out.mp4
Voice (take.mp3), music under it, and effects on the moments the picture moves:
a whoosh on each slider sweep, a pop on each style change (on the beat), a
whoosh on each swiped card, and a chime on the end card.
"""
import subprocess, sys

D = __file__.rsplit('/', 1)[0] or '.'
LIB = D + '/../swipe-reel/assets/lib'
T = 23.0
SFX = [
    ('sfx-ui-soft-whoosh', [3.2, 6.6, 8.4], 0.55),
    ('sfx-ui-bubble-pop', [12.014, 12.982, 13.95, 14.918], 0.6),
    ('sfx-ui-soft-whoosh', [16.6, 17.25, 17.85], 0.45),
    ('sfx-ui-success-chime', [18.3], 0.5),
]

src, out = sys.argv[1], sys.argv[2]
ins = ['-i', src, '-i', f'{D}/take.mp3', '-i', f'{LIB}/music-viral-dance-pop/track.mp3']
parts, labels, n = [], [], 3
parts.append(f'[1:a]aresample=48000,apad=whole_dur={T}[vo]')
parts.append(f'[2:a]aresample=48000,atrim=0:{T},volume=0.13,afade=t=in:d=0.3,afade=t=out:st={T-1.6}:d=1.6[mu]')
for name, times, vol in SFX:
    for at in times:
        ins += ['-i', f'{LIB}/{name}/clip.mp3']
        ms = int(at * 1000)
        parts.append(f'[{n}:a]aresample=48000,volume={vol},adelay={ms}|{ms}[s{n}]')
        labels.append(f'[s{n}]'); n += 1
mix = '[vo][mu]' + ''.join(labels)
parts.append(f'{mix}amix=inputs={2 + len(labels)}:normalize=0:duration=first,'
             f'loudnorm=I=-14:TP=-1.5:LRA=11,atrim=0:{T}[a]')
subprocess.run(['ffmpeg', '-v', 'error', '-y', *ins, '-filter_complex', ';'.join(parts),
                '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k',
                '-ar', '48000', '-t', str(T), '-movflags', '+faststart', out], check=True)
