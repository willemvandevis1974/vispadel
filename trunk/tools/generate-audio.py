"""Generate original, muffled underwater sound assets. Requires libmp3lame.

Usage: python3 tools/generate-audio.py [path/to/libmp3lame] [asset-name]
The generated MP3s ship with the game; this tool is not a runtime dependency.
"""
from pathlib import Path
import ctypes as C
import ctypes.util
import math
import random
import sys

candidate = sys.argv[1] if len(sys.argv) > 1 else (ctypes.util.find_library('mp3lame') or '/Applications/GIMP.app/Contents/Resources/lib/libmp3lame.0.dylib')
lib = C.CDLL(candidate)
lib.lame_init.restype = C.c_void_p
for name in ('lame_set_in_samplerate', 'lame_set_num_channels', 'lame_set_brate', 'lame_set_quality'):
    getattr(lib, name).argtypes = [C.c_void_p, C.c_int]
lib.lame_init_params.argtypes = [C.c_void_p]
lib.lame_encode_buffer_interleaved.argtypes = [C.c_void_p, C.POINTER(C.c_short), C.c_int, C.POINTER(C.c_ubyte), C.c_int]
lib.lame_encode_flush.argtypes = [C.c_void_p, C.POINTER(C.c_ubyte), C.c_int]
lib.lame_close.argtypes = [C.c_void_p]
out = Path(__file__).resolve().parent.parent / 'resources'
rate = 22050
rng = random.Random(927)
point_pitches = {
    'point': (261.63, 329.63, 392.00),       # C4, E4, G4
    'point-loss': (392.00, 311.13, 261.63),  # G4, E-flat4, C4
}

def encode(name, samples):
    state = lib.lame_init()
    for prop, value in [('in_samplerate', rate), ('num_channels', 2), ('brate', 96), ('quality', 2)]:
        getattr(lib, 'lame_set_' + prop)(state, value)
    lib.lame_init_params(state)
    pcm = (C.c_short * len(samples))(*(int(max(-1, min(1, x)) * 32767) for x in samples))
    buffer = (C.c_ubyte * (len(samples) + 20000))()
    count = lib.lame_encode_buffer_interleaved(state, pcm, len(samples)//2, buffer, len(buffer))
    data = bytes(buffer[:count])
    count = lib.lame_encode_flush(state, buffer, len(buffer))
    data += bytes(buffer[:count]); lib.lame_close(state)
    (out / (name + '.mp3')).write_bytes(data)
    print(name, len(data), 'bytes')

def make(name, duration, kind):
    result = []
    noise = 0
    water_noise = 0
    mesh_noise = 0
    pitches = point_pitches.get(kind)
    for i in range(int(rate * duration)):
        t = i / rate
        noise += .08 * (rng.uniform(-1, 1) - noise)
        if kind == 'bubble':
            # A single rounded pop with a quickly relaxing pitch.
            phase = math.tau * (285 * t + 240 * .022 * (1 - math.exp(-t / .022)))
            envelope = (1 - math.exp(-t / .009)) * math.exp(-t / .045)
            value = (.23 * math.sin(phase) + .032 * math.sin(phase * 2) + .06 * noise) * envelope
        elif kind == 'water-stream':
            # Filtered turbulence that swells gently and then dies away.
            water_noise += .023 * (noise - water_noise)
            envelope = math.sin(math.pi * t / duration) ** 2
            ripple = .8 + .12 * math.sin(math.tau * 3.1 * t) + .08 * math.sin(math.tau * 7.3 * t)
            value = .68 * (noise - water_noise) * envelope * ripple
        elif kind == 'fish-pass':
            # Two soft tail strokes within a quick sweep of water.
            brightness = .055 + .105 * math.sin(math.pi * t / duration) ** 2
            mesh_noise += brightness * (rng.uniform(-1, 1) - mesh_noise)
            water_noise += .038 * (mesh_noise - water_noise)
            wake = math.sin(math.pi * t / duration) ** 2
            tail = .22 + .70 * math.exp(-((t - .32) / .12) ** 2) + .52 * math.exp(-((t - .57) / .11) ** 2)
            value = .68 * (mesh_noise - water_noise) * wake * tail
        else:
            env = math.exp(-t / .075)
            if kind == 'racket': value = (math.sin(math.tau*(145*t+50*t*t))*.52 + noise*.7)*env
            elif kind == 'defense':
                # A yielding racket contact followed by a softer, lower bump.
                value = 0
                for delay, pitch, strength, decay in [(0, 205, .46, .029), (.047, 146, .24, .024)]:
                    age = t - delay
                    if age < 0: continue
                    phase = pitch * age + 62 * .018 * (1 - math.exp(-age / .018))
                    envelope = (1 - math.exp(-age / .006)) * math.exp(-age / decay)
                    value += strength * (math.sin(math.tau * phase) + .18 * noise) * envelope
            elif kind == 'boast':
                # Two quick, rounded pops: a distinct contact cue below the water filter.
                value = (math.sin(math.tau*(330*t+1700*t*t))*.40 + noise*.20)*math.exp(-t/.035)
                age = t-.065
                if age > 0:
                    value += math.sin(math.tau*(720*age-1000*age*age))*.32*math.exp(-age/.035)*min(1, age/.003)
            elif kind == 'smash':
                # Fast downward thump plus a short, saturated crack below the water filter cutoff.
                phase = 90*t + 100*.022*(1-math.exp(-t/.022))
                body = math.sin(math.tau*phase)*.62*math.exp(-t/.065)
                crack = (math.sin(math.tau*760*t)*.22*math.exp(-t/.014) +
                         math.sin(math.tau*1190*t)*.13*math.exp(-t/.009))
                impact = body + crack + noise*.9*math.exp(-t/.025) + rng.uniform(-1, 1)*.16*math.exp(-t/.008)
                value = math.tanh(impact*1.7)*.82
            elif kind == 'bounce': value = (math.sin(math.tau*(110*t-30*t*t))*.42 + noise*.14)*env
            elif kind == 'glass': value = (math.sin(t*math.tau*380)*.18 + math.sin(t*math.tau*610)*.12 + noise*.20)*math.exp(-t/.15)
            elif kind == 'net':
                # A quick sweep of filtered noise as the mesh flexes and settles.
                brightness = .14 + .26 * math.exp(-t/.045)
                mesh_noise += brightness * (rng.uniform(-1, 1) - mesh_noise)
                water_noise += .07 * (mesh_noise - water_noise)
                envelope = (1 - math.exp(-t/.012)) * math.exp(-t/.055)
                value = 1.5 * (mesh_noise - water_noise) * envelope
            elif kind == 'fence':
                # Inharmonic wire/steel modes and delayed rattles, audible through the water filter.
                value = sum(math.sin(math.tau*freq*t)*gain*math.exp(-t/decay)
                            for freq, gain, decay in [(310,.25,.25),(487,.19,.32),(793,.15,.19),(1249,.10,.13),(1883,.05,.08)])
                value += noise*.75*math.exp(-t/.025)
                for delay in [.045,.09,.145]:
                    age=t-delay
                    if age>0: value += (noise*.35+math.sin(math.tau*923*age)*.10)*math.exp(-age/.035)
            elif pitches:
                value = 0
                for index, pitch in enumerate(pitches):
                    age = t - index * .12
                    if age < 0: continue
                    decay = .10 if index == len(pitches) - 1 else .043
                    envelope = (1 - math.exp(-age / .008)) * math.exp(-age / decay)
                    phase = math.tau * pitch * age
                    value += .23 * (math.sin(phase) + .20 * math.sin(phase * 2)) * envelope
            value *= min(1, t/(.0008 if kind == 'smash' else .004))
        fade = min(1, (duration-t)/.03)
        result.extend([value*fade, value*fade*(.98+.02*math.sin(t*.8))])
    encode(name, result)

for name, duration in [('bubble', .38), ('water-stream', 1.7), ('fish-pass', .9),
                       ('racket', .45), ('bounce', .4), ('glass', .6), ('point', 1.25), ('fence', .85),
                       ('boast', .22), ('smash', .3), ('net', .23), ('defense', .25), ('point-loss', 1.25)]:
    if len(sys.argv) < 3 or sys.argv[2] == name:
        make(name, duration, name)
