"""Background environments. Each paints the full 300x400 canvas behind a figure."""
import math, random
from svg import *


def sky(s, top, bottom, mid=None):
    stops = [(0, top), (1, bottom)] if not mid else [(0, top), (.55, mid), (1, bottom)]
    s.add(R(0, 0, W, H, s.lin(stops)))


def skyline(s, base_y, color, lit, seed=1, tall=1.0, windows=True, op=1):
    r = random.Random(seed)
    x, out, win = -10, '', ''
    while x < W + 10:
        w = r.randint(18, 42)
        h = r.randint(40, 150) * tall
        top = base_y - h
        spire = r.random() < .25
        d = f'M{x},{H} L{x},{top:.0f} '
        if spire:
            d += f'L{x + w / 2 - 2:.0f},{top:.0f} L{x + w / 2:.0f},{top - 26:.0f} L{x + w / 2 + 2:.0f},{top:.0f} '
        d += f'L{x + w},{top:.0f} L{x + w},{H} Z'
        out += P(d, color)
        if windows and lit:
            for wy in range(int(top) + 8, H, 9):
                for wx in range(x + 4, x + w - 4, 6):
                    if r.random() < .16:
                        win += R(wx, wy, 2, 3, lit, round(r.uniform(.35, .9), 2))
        x += w + r.randint(-4, 3)
    s.add(G(out + win, f' opacity="{op}"' if op != 1 else ''))


def mountains(s, base_y, color, amp=60, seed=1, op=1):
    r = random.Random(seed)
    pts, x = [(-10, H)], -10
    while x < W + 30:
        pts.append((x, base_y - r.uniform(0, amp)))
        x += r.randint(25, 60)
    pts.append((W + 10, H))
    s.add(P('M' + ' L'.join(f'{a:.0f},{b:.0f}' for a, b in pts) + ' Z', color, op=op))


def clouds(s, color, y, op=.5, seed=4, n=5, scale=1.0):
    r = random.Random(seed)
    out = ''
    for k in range(n):
        cx, cy = r.uniform(-20, W + 20), y + r.uniform(-25, 25)
        for j in range(4):
            out += E(cx + j * 22 * scale - 30, cy - r.uniform(0, 14), r.uniform(26, 44) * scale, r.uniform(10, 18) * scale, color)
    s.add(G(out, f' opacity="{op}"'))


def lightning(s, x, y0, y1, color, seed=9, w=3, op=1):
    r = random.Random(seed)
    d = jag(r, x, y0, x + r.uniform(-50, 50), y1, n=8, amp=18)
    s.add(P(d, stroke=color, sw=w * 3, op=.18 * op))
    s.add(P(d, stroke=color, sw=w, op=op))
    s.add(P(d, stroke='#ffffff', sw=w * .4, op=op))


def stars(s, n=60, seed=3, y1=H, color='#fff'):
    r = random.Random(seed)
    s.add(G(''.join(C(r.uniform(0, W), r.uniform(0, y1), r.uniform(.3, 1.3), color, round(r.uniform(.2, .9), 2)) for _ in range(n))))


def waves(s, y, color, n=5, op=.6, seed=2):
    r = random.Random(seed)
    out = ''
    for k in range(n):
        yy = y + k * 22
        d = f'M-10,{yy}'
        for x in range(0, W + 40, 40):
            d += f' Q{x + 10},{yy - r.uniform(6, 14):.0f} {x + 20},{yy} T{x + 40},{yy}'
        d += f' L{W + 20},{H} L-10,{H} Z'
        out += P(d, shade(color, -k * .12), op=op)
    s.add(G(out))


def flames(s, base_y, colors, n=9, seed=4, hmin=60, hmax=170, op=1):
    r = random.Random(seed)
    for layer, col in enumerate(colors):
        out = ''
        for k in range(n):
            x = r.uniform(-20, W + 20)
            h = r.uniform(hmin, hmax) * (1 - layer * .25)
            w = r.uniform(26, 50)
            out += P(f'M{x - w:.0f},{base_y} C{x - w:.0f},{base_y - h * .5:.0f} {x - 6:.0f},{base_y - h * .6:.0f} {x + r.uniform(-14, 14):.0f},{base_y - h:.0f} '
                     f'C{x + 6:.0f},{base_y - h * .55:.0f} {x + w:.0f},{base_y - h * .45:.0f} {x + w:.0f},{base_y} Z', col)
        s.add(G(out + R(-10, base_y, W + 20, H, col), f' opacity="{op}"'))


def grid_floor(s, y, color, op=.35):
    out = ''
    for k in range(-8, 9):
        out += P(f'M150,{y} L{150 + k * 60},{H}', stroke=color, sw=1)
    yy, step = y, 4
    while yy < H:
        out += P(f'M0,{yy:.0f} L{W},{yy:.0f}', stroke=color, sw=1)
        step *= 1.4; yy += step
    s.add(G(out, f' opacity="{op}"'))


def pillars(s, color, hi, n=4, op=.9):
    out = ''
    for k in range(n):
        x = 10 + k * (W - 40) / (n - 1)
        out += R(x, 40, 22, H, color) + R(x + 3, 40, 4, H, hi, .25) + R(x - 4, 36, 30, 10, color)
    s.add(G(out, f' opacity="{op}"'))


def hexes(s, color, op=.25, seed=1, n=10):
    r = random.Random(seed)
    out = ''
    for k in range(n):
        cx, cy, rr = r.uniform(0, W), r.uniform(0, 260), r.uniform(8, 20)
        pts = ' '.join(f'{cx + rr * math.cos(math.radians(60 * j)):.1f},{cy + rr * math.sin(math.radians(60 * j)):.1f}' for j in range(6))
        out += f'<polygon points="{pts}" fill="none" stroke="{color}" stroke-width="1.5"/>'
    s.add(G(out, f' opacity="{op}"'))


def circuitry(s, color, op=.3, seed=2):
    r = random.Random(seed)
    out = ''
    for k in range(16):
        x, y = r.uniform(0, W), r.uniform(0, H)
        d = f'M{x:.0f},{y:.0f}'
        for j in range(3):
            if r.random() < .5: x += r.choice([-1, 1]) * r.uniform(15, 40)
            else: y += r.choice([-1, 1]) * r.uniform(15, 40)
            d += f' L{x:.0f},{y:.0f}'
        out += P(d, stroke=color, sw=1.2) + C(x, y, 2.2, color)
    s.add(G(out, f' opacity="{op}"'))


def swirl(s, cx, cy, color, n=6, op=.35, rmax=200):
    out = ''
    for k in range(n):
        r0 = 20 + k * rmax / n
        out += P(f'M{cx - r0},{cy} A{r0},{r0 * .55} 0 0 1 {cx + r0},{cy}', stroke=color, sw=2 + k * .3)
        out += P(f'M{cx + r0 * .9},{cy + 8} A{r0 * .9},{r0 * .5} 0 0 1 {cx - r0 * .9},{cy + 8}', stroke=color, sw=1.2, op=.6)
    s.add(G(out, f' opacity="{op}"'))


def scene(s, kind, pal, seed=1):
    """pal: dict with bg1 (top), bg2 (bottom), glow (accent)."""
    a, b, g = pal['bg1'], pal['bg2'], pal['glow']
    if kind == 'city':
        sky(s, a, b, mix(a, g, .25))
        halo(s, 150, 150, 170, g, .45)
        skyline(s, 330, shade(b, -.35), None, seed + 1, tall=1.5, windows=False, op=.55)
        smoke(s, shade(a, .3), 200, 320, 5, .12, seed)
        skyline(s, 360, shade(b, -.6), mix(g, '#ffffff', .4), seed, tall=1.1)
    elif kind == 'storm':
        sky(s, shade(a, -.3), b, a)
        clouds(s, shade(a, -.45), 60, .7, seed, 6, 1.4)
        lightning(s, 40 + seed * 37 % 60, -10, 260, g, seed, 2.5, .9)
        lightning(s, 250 - seed * 13 % 40, -10, 200, g, seed + 3, 2, .7)
        halo(s, 150, 160, 150, g, .4)
        clouds(s, shade(b, -.3), 320, .8, seed + 2, 6, 1.6)
    elif kind == 'void':
        sky(s, shade(a, -.5), shade(b, -.4), a)
        stars(s, 90, seed)
        halo(s, 200, 120, 160, g, .35)
        halo(s, 80, 260, 120, mix(g, '#ff3fa4', .5), .25)
        swirl(s, 150, 170, g, 6, .18)
    elif kind == 'fire':
        sky(s, shade(a, -.5), b, a)
        halo(s, 150, 260, 220, g, .55)
        particles(s, mix(g, '#ffffff', .4), 40, 0, 380, 2.4, seed)
        flames(s, 400, [shade(b, -.2), b, g], 10, seed, 80, 190, .9)
    elif kind == 'sea':
        sky(s, a, b, mix(a, b, .5))
        rays(s, 150, -40, '#ffffff', 10, .07, 500, 4, seed)
        halo(s, 150, 160, 150, g, .35)
        particles(s, '#cfefff', 30, 0, 400, 2, seed, .5)
        waves(s, 330, shade(b, -.2), 4, .8, seed)
    elif kind == 'lab':
        sky(s, a, b)
        circuitry(s, g, .28, seed)
        hexes(s, g, .22, seed)
        halo(s, 150, 150, 150, g, .35)
        grid_floor(s, 300, g, .3)
    elif kind == 'temple':
        sky(s, a, b, mix(a, g, .2))
        rays(s, 150, 40, g, 16, .1, 460, 4, seed)
        pillars(s, shade(b, -.5), g, 4, .7)
        halo(s, 150, 150, 140, g, .5)
        smoke(s, shade(a, .3), 250, 380, 6, .14, seed)
    elif kind == 'sky':
        sky(s, a, b, mix(a, '#ffffff', .2))
        rays(s, 150, 120, '#ffffff', 18, .1, 460, 4, seed)
        halo(s, 150, 140, 170, g, .55)
        clouds(s, '#ffffff', 300, .35, seed, 6, 1.5)
        clouds(s, shade(b, .2), 360, .6, seed + 1, 6, 1.6)
    elif kind == 'swamp':
        sky(s, shade(a, -.3), b, a)
        halo(s, 150, 170, 160, g, .35)
        mountains(s, 300, shade(b, -.4), 90, seed, .8)
        smoke(s, mix(g, '#ffffff', .3), 230, 380, 8, .14, seed)
        particles(s, g, 30, 0, 380, 1.8, seed)
    elif kind == 'ruins':
        sky(s, a, b, mix(a, g, .2))
        halo(s, 150, 150, 160, g, .4)
        skyline(s, 340, shade(b, -.5), None, seed, tall=1.2, windows=False)
        smoke(s, shade(b, .25), 180, 360, 7, .16, seed)
        particles(s, mix(g, '#fff', .3), 30, 0, 400, 1.8, seed)
    else:  # studio
        sky(s, a, b)
        halo(s, 150, 160, 170, g, .5)
        smoke(s, shade(a, .35), 60, 380, 7, .12, seed)
