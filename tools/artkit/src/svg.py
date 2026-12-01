"""Tiny SVG builder + shared painting helpers for the card art system.

Canvas: 300 x 400 (3:4). Key light from upper left, coloured rim light from the right.
Everything is flat vector with gradients (no blur/turbulence filters) so phones render fast.
"""
import math, random

W, H = 300, 400


def hexrgb(h):
    if h[0] == '#': h = h[1:]
    if len(h) == 3: h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2]
    if len(h) != 6: print('BADHEX', h)
    D = '0123456789abcdef'
    h = h.lower()
    return [D.find(h[0]) * 16 + D.find(h[1]), D.find(h[2]) * 16 + D.find(h[3]), D.find(h[4]) * 16 + D.find(h[5])]


def rgbhex(r, g, b):
    D = '0123456789abcdef'
    o = '#'
    for v in (r, g, b):
        n = max(0, min(255, int(round(v))))
        o += D[n // 16] + D[n % 16]
    return o


def mix(a, b, t):
    A, B = hexrgb(a), hexrgb(b)
    return rgbhex(*[A[i] + (B[i] - A[i]) * t for i in range(3)])


def shade(c, t):   # t<0 darker toward near-black blue, t>0 lighter
    return mix(c, '#0b0d14', -t) if t < 0 else mix(c, '#ffffff', t)


class Svg:
    def __init__(self, seed=1):
        self.defs, self.body, self.n = [], [], 0
        self.rnd = random.Random(seed)

    def id(self, p='i'):
        self.n += 1
        return f'{p}{self.n}'

    def add(self, s):
        self.body.append(s)

    def lin(self, stops, x1=0, y1=0, x2=0, y2=1, units=None):
        i = self.id('g')
        u = f' gradientUnits="{units}"' if units else ''
        st = ''.join(f'<stop offset="{o}" stop-color="{c}"' + (f' stop-opacity="{a}"' if a != 1 else '') + '/>'
                     for o, c, a in [(s + (1,))[:3] for s in stops])
        self.defs.append(f'<linearGradient id="{i}" x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}"{u}>{st}</linearGradient>')
        return f'url(#{i})'

    def rad(self, stops, cx=.5, cy=.5, r=.5, units=None, fx=None, fy=None):
        i = self.id('g')
        u = f' gradientUnits="{units}"' if units else ''
        f = f' fx="{fx}" fy="{fy}"' if fx is not None else ''
        st = ''.join(f'<stop offset="{o}" stop-color="{c}"' + (f' stop-opacity="{a}"' if a != 1 else '') + '/>'
                     for o, c, a in [(s + (1,))[:3] for s in stops])
        self.defs.append(f'<radialGradient id="{i}" cx="{cx}" cy="{cy}" r="{r}"{f}{u}>{st}</radialGradient>')
        return f'url(#{i})'

    def clip(self, inner):
        i = self.id('c')
        self.defs.append(f'<clipPath id="{i}">{inner}</clipPath>')
        return f'url(#{i})'

    def out(self):
        return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}">'
                f'<defs>{"".join(self.defs)}</defs>{"".join(self.body)}</svg>')


def P(d, fill='none', stroke=None, sw=None, op=None, extra=''):
    s = f'<path d="{d}" fill="{fill}"'
    if stroke: s += f' stroke="{stroke}" stroke-width="{sw or 2}" stroke-linejoin="round" stroke-linecap="round"'
    if op is not None: s += f' opacity="{op}"'
    return s + extra + '/>'


def C(cx, cy, r, fill, op=None, extra=''):
    return f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="{r:.1f}" fill="{fill}"' + (f' opacity="{op}"' if op is not None else '') + extra + '/>'


def E(cx, cy, rx, ry, fill, op=None, extra=''):
    return f'<ellipse cx="{cx:.1f}" cy="{cy:.1f}" rx="{rx:.1f}" ry="{ry:.1f}" fill="{fill}"' + (f' opacity="{op}"' if op is not None else '') + extra + '/>'


def R(x, y, w, h, fill, op=None, extra=''):
    return f'<rect x="{x:.1f}" y="{y:.1f}" width="{w:.1f}" height="{h:.1f}" fill="{fill}"' + (f' opacity="{op}"' if op is not None else '') + extra + '/>'


def G(inner, extra=''):
    return f'<g{extra}>{inner}</g>'


def mirror(d):
    """Mirror an absolute path (only M L C Q Z with numbers) across x=150."""
    toks, out, i = d.replace(',', ' ').split(), [], 0
    isx = True
    for t in toks:
        if t.isalpha():
            out.append(t); isx = True
        else:
            v = float(t)
            out.append(f'{300 - v:.1f}' if isx else f'{v:.1f}')
            isx = not isx
    return ' '.join(out)


def star_pts(cx, cy, r1, r2, n=5, rot=-90):
    pts = []
    for k in range(n * 2):
        r = r1 if k % 2 == 0 else r2
        a = math.radians(rot + k * 180 / n)
        pts.append(f'{cx + r * math.cos(a):.1f},{cy + r * math.sin(a):.1f}')
    return 'M' + ' L'.join(pts) + ' Z'


def bolt_path(x, y, s=1.0):
    pts = [(0, -22), (-9, 2), (-1, 2), (-6, 22), (10, -4), (2, -4), (8, -22)]
    return 'M' + ' L'.join(f'{x + px * s:.1f},{y + py * s:.1f}' for px, py in pts) + ' Z'


def jag(rnd, x1, y1, x2, y2, n=7, amp=10):
    pts = [(x1, y1)]
    for k in range(1, n):
        t = k / n
        pts.append((x1 + (x2 - x1) * t + rnd.uniform(-amp, amp), y1 + (y2 - y1) * t + rnd.uniform(-amp * .4, amp * .4)))
    pts.append((x2, y2))
    return 'M' + ' L'.join(f'{a:.1f},{b:.1f}' for a, b in pts)


# ---------------- atmosphere / texture ----------------

def grain(s, op=.07):
    """Cheap print-grain: tiny scattered specks via a pattern tile."""
    i = s.id('p')
    r = random.Random(7)
    dots = ''.join(f'<rect x="{r.randint(0, 23)}" y="{r.randint(0, 23)}" width="1" height="1" fill="{"#fff" if k % 2 else "#000"}"/>' for k in range(26))
    s.defs.append(f'<pattern id="{i}" width="24" height="24" patternUnits="userSpaceOnUse">{dots}</pattern>')
    s.add(R(0, 0, W, H, f'url(#{i})', op))


def vignette(s, strength=.75, color='#05060a'):
    g = s.rad([(0, color, 0), (.62, color, 0), (1, color, strength)], cx=.5, cy=.42, r=.75)
    s.add(R(0, 0, W, H, g))


def smoke(s, color, y0=0, y1=H, n=6, op=.10, seed=3):
    r = random.Random(seed)
    out = ''
    for k in range(n):
        y = r.uniform(y0, y1)
        x = r.uniform(-60, 200)
        w = r.uniform(140, 260)
        h = r.uniform(18, 46)
        d = (f'M{x:.0f},{y:.0f} C{x + w * .25:.0f},{y - h:.0f} {x + w * .55:.0f},{y + h * .3:.0f} {x + w * .7:.0f},{y - h * .6:.0f} '
             f'C{x + w * .85:.0f},{y - h:.0f} {x + w:.0f},{y - h * .2:.0f} {x + w + 20:.0f},{y + h * .2:.0f} '
             f'C{x + w * .7:.0f},{y + h * .9:.0f} {x + w * .3:.0f},{y + h * .5:.0f} {x - 10:.0f},{y + h * .6:.0f} Z')
        out += P(d, color, op=round(op * r.uniform(.5, 1.2), 3))
    s.add(G(out))


def rays(s, cx, cy, color, n=14, op=.12, r=420, width=5, seed=2):
    rr = random.Random(seed)
    out = ''
    for k in range(n):
        a = math.radians(k * 360 / n + rr.uniform(-6, 6))
        w = math.radians(rr.uniform(width * .5, width))
        out += P(f'M{cx},{cy} L{cx + r * math.cos(a - w):.0f},{cy + r * math.sin(a - w):.0f} L{cx + r * math.cos(a + w):.0f},{cy + r * math.sin(a + w):.0f} Z', color)
    s.add(G(out, f' opacity="{op}"'))


def particles(s, color, n=24, y0=0, y1=H, rmax=2.2, seed=5, op=.8):
    r = random.Random(seed)
    s.add(G(''.join(C(r.uniform(0, W), r.uniform(y0, y1), r.uniform(.6, rmax), color, round(r.uniform(.3, 1), 2)) for _ in range(n)), f' opacity="{op}"'))


def halo(s, cx, cy, rad, color, op=.75):
    g = s.rad([(0, color, op), (.45, color, op * .35), (1, color, 0)])
    s.add(E(cx, cy, rad, rad, g))
