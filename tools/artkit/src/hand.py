"""Foreshortened open hand reaching toward the viewer (palm out, fingers spread, slightly curled)."""
import math
from svg import P, E, C, G, shade


def reach_hand(s, cx=196, cy=318, scale=1.0, skin='#c68b5e', sleeve='#1a1c24', nail=None, rim='#ff3b47', glove=None, trim='#c9d2e0'):
    col = glove or skin
    sh = '#120a0e'
    out = ''
    k = scale
    X = lambda x: cx + x * k
    Y = lambda y: cy + y * k
    # forearm + sleeve, coming from lower right, mostly hidden (foreshortened)
    out += P(f'M{X(10)},{Y(140)} C{X(-6)},{Y(110)} {X(-22)},{Y(80)} {X(-26)},{Y(44)} L{X(40)},{Y(36)} C{X(52)},{Y(70)} {X(66)},{Y(110)} {X(80)},{Y(140)} Z',
             s.lin([(0, shade(sleeve, .18)), (1, shade(sleeve, -.35))]), '#05060a', 2.2)
    out += P(f'M{X(-6)},{Y(110)} C{X(14)},{Y(104)} {X(40)},{Y(104)} {X(62)},{Y(112)}', stroke=shade(sleeve, -.5), sw=2.4, op=.8)
    out += P(f'M{X(52)},{Y(60)} C{X(60)},{Y(90)} {X(70)},{Y(118)} {X(80)},{Y(140)}', stroke=rim, sw=2.2, op=.7)
    # cuff
    out += E(X(7), Y(40), 38 * k, 15 * k, s.lin([(0, shade(sleeve, .3)), (1, shade(sleeve, -.3))]), extra=' stroke="#05060a" stroke-width="2.2"')
    out += E(X(7), Y(37), 30 * k, 9 * k, trim, .35)
    # palm (wide, foreshortened)
    palm = (f'M{X(-30)},{Y(36)} C{X(-40)},{Y(10)} {X(-40)},{Y(-22)} {X(-30)},{Y(-44)} L{X(40)},{Y(-48)} '
            f'C{X(50)},{Y(-24)} {X(50)},{Y(6)} {X(42)},{Y(34)} Q{X(6)},{Y(48)} {X(-30)},{Y(36)} Z')
    pal = s.lin([(0, shade(col, .16)), (1, shade(col, -.2))])
    # fingers: base x, length, width, angle (deg from up), curl
    fingers = [(-26, 46, 22, -24), (-6, 56, 23, -8), (15, 53, 22, 8), (34, 40, 20, 24)]
    fo = ''
    for i, (bx, L, w, a) in enumerate(fingers):
        ang = math.radians(a)
        x0, y0 = X(bx), Y(-40)
        dx, dy = math.sin(ang), -math.cos(ang)
        x1, y1 = x0 + dx * L * k, y0 + dy * L * k
        px, py = -dy, dx
        hw = w * k / 2
        tip = hw * 1.02
        d = (f'M{x0 + px * hw:.1f},{y0 + py * hw:.1f} L{x1 + px * hw * .9:.1f},{y1 + py * hw * .9:.1f} '
             f'A{tip:.1f},{tip:.1f} 0 0 0 {x1 - px * hw * .9:.1f},{y1 - py * hw * .9:.1f} L{x0 - px * hw:.1f},{y0 - py * hw:.1f} Z')
        fo += P(d, pal, '#05060a', 2.2)
        # knuckle creases
        for t in (.36, .66):
            cxk, cyk = x0 + dx * L * k * t, y0 + dy * L * k * t
            fo += P(f'M{cxk + px * hw * .7:.1f},{cyk + py * hw * .7:.1f} Q{cxk + dx * 3:.1f},{cyk + dy * 3:.1f} {cxk - px * hw * .7:.1f},{cyk - py * hw * .7:.1f}', stroke=shade(col, -.45), sw=1.4, op=.8)
        # side shadow
        fo += P(f'M{x0 - px * hw * .55:.1f},{y0 - py * hw * .55:.1f} L{x1 - px * hw * .55:.1f},{y1 - py * hw * .55:.1f}', stroke=sh, sw=hw * .7, op=.22)
        fo += P(f'M{x0 + px * hw * .45:.1f},{y0 + py * hw * .45:.1f} L{x1 + px * hw * .45 - dx * 6:.1f},{y1 + py * hw * .45 - dy * 6:.1f}', stroke='#ffffff', sw=2, op=.22)
        # foreshortened curl: darker distal segment and a lit fingertip pad facing the viewer
        bx2, by2 = x0 + dx * L * k * .66, y0 + dy * L * k * .66
        fo += P(f'M{bx2 + px * hw:.1f},{by2 + py * hw:.1f} L{x1 + px * hw * .9:.1f},{y1 + py * hw * .9:.1f} A{tip:.1f},{tip:.1f} 0 0 0 {x1 - px * hw * .9:.1f},{y1 - py * hw * .9:.1f} L{bx2 - px * hw:.1f},{by2 - py * hw:.1f} Z', sh, op=.2)
        fo += E(x1 - dx * hw * .25, y1 - dy * hw * .25, hw * .7, hw * .55, '#ffffff', .16)
        if nail and not glove:
            nx, ny = x1 - dx * hw * .3, y1 - dy * hw * .3
            fo += E(nx, ny, hw * .62, hw * .78, nail, extra=f' transform="rotate({a:.0f} {nx:.1f} {ny:.1f})" stroke="#05060a" stroke-width="1"')
    out += fo
    out += P(palm, pal, '#05060a', 2.2)
    # palm lines and cup shadow
    out += P(f'M{X(-28)},{Y(-14)} C{X(-6)},{Y(-26)} {X(18)},{Y(-28)} {X(40)},{Y(-22)}', stroke=shade(col, -.5), sw=1.6, op=.8)
    out += P(f'M{X(-24)},{Y(10)} C{X(-6)},{Y(-6)} {X(10)},{Y(-14)} {X(26)},{Y(-16)}', stroke=shade(col, -.5), sw=1.4, op=.7)
    out += P(f'M{X(-6)},{Y(30)} C{X(-10)},{Y(10)} {X(-6)},{Y(-6)} {X(4)},{Y(-20)}', stroke=shade(col, -.5), sw=1.2, op=.6)
    out += E(X(8), Y(-2), 26 * k, 22 * k, sh, .18)
    # thumb, reaching left and toward viewer
    th = (f'M{X(-30)},{Y(20)} C{X(-50)},{Y(16)} {X(-66)},{Y(0)} {X(-78)},{Y(-22)} C{X(-84)},{Y(-34)} {X(-70)},{Y(-44)} {X(-60)},{Y(-34)} '
          f'C{X(-52)},{Y(-22)} {X(-44)},{Y(-10)} {X(-32)},{Y(-8)} Z')
    out += P(th, pal, '#05060a', 2.2)
    out += P(f'M{X(-58)},{Y(-6)} Q{X(-54)},{Y(-14)} {X(-46)},{Y(-14)}', stroke=shade(col, -.45), sw=1.4)
    if nail and not glove:
        out += E(X(-71), Y(-32), 6 * k, 7.5 * k, nail, extra=f' transform="rotate(-40 {X(-71):.1f} {Y(-32):.1f})" stroke="#05060a" stroke-width="1"')
    # rim light on the hand's right edge
    out += P(f'M{X(44)},{Y(-40)} C{X(50)},{Y(-14)} {X(48)},{Y(10)} {X(42)},{Y(32)}', stroke=rim, sw=2.4, op=.75)
    s.add(G(out))
