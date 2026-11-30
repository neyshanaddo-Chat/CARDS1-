"""Character rig: a heroic-proportion bust (small head, broad shoulders) with cel shading,
rim light, costume layers, headgear, expressions and props. Driven entirely by a dict so new
characters only need a config entry."""
import math
from svg import *
from scenes import flames

CX = 150
# Head geometry (adult proportions: head ~ 1/3.4 of shoulder span)
HT, HY = 104, 150          # skull top, eye line region centre


def head_path(w=29, jaw=.8, chin=9, long=0, fem=False):
    """Front-ish head outline. w = half width at temples, jaw = jaw width factor, chin = half chin width."""
    t, b = HT - long * .3, 196 + long
    jw = w * jaw
    ch = chin
    cheek = w + (1 if not fem else 0)
    return (f'M{CX},{t} C{CX + w * .78:.1f},{t} {CX + w + 2:.1f},{t + 16} {CX + cheek:.1f},{t + 38} '
            f'C{CX + cheek:.1f},{t + 52} {CX + w - 2:.1f},{t + 62} {CX + jw + 2:.1f},{b - 22} '
            f'L{CX + ch + 3:.1f},{b - 4} Q{CX},{b + 2} {CX - ch - 3:.1f},{b - 4} '
            f'L{CX - jw - 2:.1f},{b - 22} C{CX - w + 2:.1f},{t + 62} {CX - cheek:.1f},{t + 52} {CX - cheek:.1f},{t + 38} '
            f'C{CX - w - 2:.1f},{t + 16} {CX - w * .78:.1f},{t} {CX},{t} Z')


TORSO = ('M28,400 L34,300 C36,262 58,240 96,229 L128,218 L150,226 L172,218 L204,229 '
         'C242,240 264,262 266,300 L272,400 Z')
TORSO_SLIM = ('M44,400 L50,302 C52,266 70,246 102,234 L130,220 L150,227 L170,220 L198,234 '
              'C230,246 248,266 250,302 L256,400 Z')
TORSO_HULK = ('M6,400 L12,292 C14,246 46,222 92,214 L126,204 L150,212 L174,204 L208,214 '
              'C254,222 286,246 288,292 L294,400 Z')


def emblem(kind, x, y, r, fill, stroke):
    k = kind
    if k == 'bolt':
        return P(bolt_path(x, y, r / 22), fill, stroke, 1.5)
    if k == 'star':
        return P(star_pts(x, y, r, r * .42), fill, stroke, 1.5)
    if k == 'diamond':
        return P(f'M{x},{y - r} L{x + r * .75},{y} L{x},{y + r} L{x - r * .75},{y} Z', fill, stroke, 1.5) + P(f'M{x},{y - r * .5} L{x + r * .35},{y} L{x},{y + r * .5} L{x - r * .35},{y} Z', stroke, op=.5)
    if k == 'wing':
        d = f'M{x},{y + r * .5} C{x - r * .4},{y - r * .2} {x - r},{y - r * .4} {x - r * 1.3},{y - r * .7} C{x - r},{y + r * .1} {x - r * .5},{y + r * .4} {x},{y + r * .9} Z'
        return P(d, fill, stroke, 1.2) + P(mirror(d) if False else d.replace(f'{x - r * 1.3}', f'{x + r * 1.3}'), fill, stroke, 1.2, extra=f' transform="translate({2 * x} 0) scale(-1 1)"')
    if k == 'eye':
        return P(f'M{x - r},{y} Q{x},{y - r * .8} {x + r},{y} Q{x},{y + r * .8} {x - r},{y} Z', fill, stroke, 1.5) + C(x, y, r * .32, stroke)
    if k == 'ring':
        return C(x, y, r, 'none', extra=f' stroke="{fill}" stroke-width="{r * .32:.1f}"') + C(x, y, r * .35, stroke)
    if k == 'skull':
        return (P(f'M{x - r * .8},{y} C{x - r * .8},{y - r * 1.1} {x + r * .8},{y - r * 1.1} {x + r * .8},{y} L{x + r * .5},{y + r * .4} L{x + r * .5},{y + r * .8} L{x - r * .5},{y + r * .8} L{x - r * .5},{y + r * .4} Z', fill, stroke, 1.2)
                + E(x - r * .32, y - r * .1, r * .22, r * .25, stroke) + E(x + r * .32, y - r * .1, r * .22, r * .25, stroke))
    if k == 'flame':
        return P(f'M{x},{y + r} C{x - r},{y + r} {x - r * .9},{y} {x - r * .3},{y - r * .4} C{x - r * .3},{y} {x},{y} {x},{y - r} C{x + r * .6},{y - r * .4} {x + r},{y + r * .1} {x + r * .6},{y + r * .6} C{x + r * .4},{y + r} {x + r * .2},{y + r} {x},{y + r} Z', fill, stroke, 1.2)
    if k == 'wave':
        return P(f'M{x - r},{y + r * .3} Q{x - r * .5},{y - r * .8} {x},{y} T{x + r},{y - r * .2} L{x + r},{y + r * .6} L{x - r},{y + r * .6} Z', fill, stroke, 1.2)
    if k == 'hex':
        pts = ' L'.join(f'{x + r * math.cos(math.radians(60 * j + 30)):.1f},{y + r * math.sin(math.radians(60 * j + 30)):.1f}' for j in range(6))
        return P(f'M{pts} Z', fill, stroke, 1.5) + C(x, y, r * .3, stroke)
    if k == 'crescent':
        return P(f'M{x + r * .3},{y - r} A{r},{r} 0 1 0 {x + r * .3},{y + r} A{r * .75},{r * .8} 0 1 1 {x + r * .3},{y - r} Z', fill, stroke, 1.2)
    if k == 'spiral':
        return P(f'M{x},{y} m-{r * .2},0 a{r * .2},{r * .2} 0 1 1 {r * .4},0 a{r * .45},{r * .45} 0 1 1 -{r * .9},0 a{r * .7},{r * .7} 0 1 1 {r * 1.4},0 a{r * .95},{r * .95} 0 1 1 -{r * 1.9},0', stroke=fill, sw=2.2)
    if k == 'fang':
        return P(f'M{x - r},{y - r * .6} L{x + r},{y - r * .6} L{x + r * .35},{y + r} L{x},{y - r * .1} L{x - r * .35},{y + r} Z', fill, stroke, 1.2)
    if k == 'cross':
        return P(f'M{x - r * .25},{y - r} L{x + r * .25},{y - r} L{x + r * .25},{y - r * .25} L{x + r},{y - r * .25} L{x + r},{y + r * .25} L{x + r * .25},{y + r * .25} L{x + r * .25},{y + r} L{x - r * .25},{y + r} L{x - r * .25},{y + r * .25} L{x - r},{y + r * .25} L{x - r},{y - r * .25} L{x - r * .25},{y - r * .25} Z', fill, stroke, 1.2)
    if k == 'gear':
        teeth = ''.join(f'L{x + r * (1 if j % 2 == 0 else .78) * math.cos(math.radians(j * 22.5)):.1f},{y + r * (1 if j % 2 == 0 else .78) * math.sin(math.radians(j * 22.5)):.1f} ' for j in range(16))
        return P('M' + teeth[1:] + 'Z', fill, stroke, 1.2) + C(x, y, r * .35, stroke)
    if k == 'crown':
        return P(f'M{x - r},{y + r * .5} L{x - r},{y - r * .5} L{x - r * .5},{y} L{x},{y - r * .8} L{x + r * .5},{y} L{x + r},{y - r * .5} L{x + r},{y + r * .5} Z', fill, stroke, 1.2)
    if k == 'arrow':
        return P(f'M{x},{y - r} L{x + r * .8},{y + r * .1} L{x + r * .3},{y + r * .1} L{x + r * .3},{y + r} L{x - r * .3},{y + r} L{x - r * .3},{y + r * .1} L{x - r * .8},{y + r * .1} Z', fill, stroke, 1.2)
    return ''


class Fig:
    def __init__(self, s, cfg):
        self.s, self.c = s, cfg
        c = cfg
        self.skin = c.get('skin', '#c68b5e')
        self.fem = c.get('fem', False)
        self.suit = c.get('suit', '#2a3350')
        self.suit2 = c.get('suit2', shade(self.suit, -.35))
        self.trim = c.get('trim', '#c9d2e0')
        self.glow = c.get('glow', '#5ad1ff')
        self.rim = c.get('rim', self.glow)
        self.hairc = c.get('hairc', '#1b1512')
        self.build = c.get('build', 'normal')
        self.w = c.get('headw', 27 if self.fem else 29)
        self.jaw = c.get('jaw', .72 if self.fem else .86)
        self.chin = c.get('chin', 7 if self.fem else 10)
        self.long = c.get('long', 0)
        self.torso = {'slim': TORSO_SLIM, 'hulk': TORSO_HULK}.get(self.build, TORSO)
        self.hp = head_path(self.w, self.jaw, self.chin, self.long, self.fem)

    # ---------- drawing order ----------
    def draw(self):
        c = self.c
        self.back_props()
        if c.get('cape'): self.cape()
        if c.get('hood'): self.hood_back()
        if c.get('hair') in ('long', 'ponytail', 'wild', 'braids', 'mane'): self.hair_back()
        self.body()
        self.neck()
        self.head()
        self.face()
        self.headgear()
        self.collar()
        if c.get('hood'): self.hood_front()
        self.front_props()

    # ---------- body ----------
    def body(self):
        s, c = self.s, self.c
        tp = self.torso
        clip = s.clip(f'<path d="{tp}"/>')
        g = s.lin([(0, shade(self.suit, .12)), (1, shade(self.suit, -.3))])
        s.add(P(tp, g))
        inner = ''
        style = c.get('outfit', 'suit')
        if style == 'armor':
            inner += self.armor_plates()
        elif style == 'coat':
            inner += self.coat()
        elif style == 'robe':
            inner += self.robe()
        elif style == 'tech':
            inner += self.tech()
        else:
            inner += self.suit_lines()
        if c.get('belt_strap'):
            inner += P('M70,250 L230,400', stroke=shade(self.suit2, -.2), sw=16) + P('M70,250 L230,400', stroke=self.trim, sw=1.2, op=.5)
            inner += ''.join(R(95 + k * 30, 274 + k * 27.5, 10, 8, self.trim, .8, extra=f' transform="rotate(42 {100 + k * 30} {278 + k * 27.5})"') for k in range(4))
        if c.get('emblem'):
            ex, ey, er = 150, 286, 20 if self.build != 'hulk' else 24
            inner += C(ex, ey, er + 8, shade(self.suit2, -.3), .9) + C(ex, ey, er + 8, 'none', extra=f' stroke="{self.trim}" stroke-width="1.5" opacity=".7"')
            inner += emblem(c['emblem'], ex, ey, er, c.get('emblemc', self.glow), shade(self.suit2, -.4))
        # cel shadow on the right half, highlight on the left shoulder, rim light
        inner += R(0, 190, 300, 210, s.lin([(0, '#060812', .1), (.45, '#060812', 0), (.6, '#060812', .18), (1, '#060812', .5)], 0, 0, 300, 0, 'userSpaceOnUse'))
        inner += P('M40,300 C44,268 62,248 96,236', stroke='#ffffff', sw=3, op=.18)
        s.add(G(inner, f' clip-path="{clip}"'))
        s.add(P(tp, stroke=self.rim, sw=2.2, op=.55, extra=' stroke-dasharray="0 150 400"'))
        s.add(P(tp, stroke='#05060a', sw=2.2, op=.7))

    def suit_lines(self):
        d2, t = self.suit2, self.trim
        o = P('M96,229 C120,260 140,270 150,300 C160,270 180,260 204,229', stroke=d2, sw=3)
        o += P('M150,300 L150,400', stroke=d2, sw=2.5)
        o += P('M58,330 C90,320 110,330 130,360 M242,330 C210,320 190,330 170,360', stroke=d2, sw=2, op=.7)
        o += P('M96,229 C120,258 140,268 150,296 C160,268 180,258 204,229', stroke=t, sw=1, op=.35)
        if self.c.get('sash'):
            o += P('M60,250 C120,270 190,300 260,250 L262,268 C190,320 120,290 58,268 Z', self.c['sash'], op=.9)
        return o

    def armor_plates(self):
        d2, t, base = self.suit2, self.trim, self.suit
        o = ''
        # chest plate
        o += P('M100,236 L150,250 L200,236 L212,300 C190,330 170,340 150,346 C130,340 110,330 88,300 Z', shade(base, .08), shade(base, -.45), 2)
        o += P('M150,252 L150,344', stroke=shade(base, -.45), sw=2)
        o += P('M104,244 L148,256 M196,244 L152,256', stroke=t, sw=1.4, op=.6)
        o += P('M94,300 C120,318 140,326 150,330 C160,326 180,318 206,300', stroke=shade(base, -.45), sw=2)
        # abdominal bands
        for k in range(3):
            y = 352 + k * 18
            o += P(f'M78,{y} Q150,{y + 12} 222,{y}', stroke=shade(base, -.5), sw=2)
        # pauldrons
        for side in (-1, 1):
            cx = 150 + side * 100
            for k in range(3):
                rr = 52 - k * 9
                d = f'M{cx - rr},{252 + k * 14} Q{cx},{214 + k * 14} {cx + rr},{252 + k * 14} L{cx + rr - 6},{262 + k * 14} Q{cx},{230 + k * 14} {cx - rr + 6},{262 + k * 14} Z'
                o += P(d, shade(base, .15 - k * .1), shade(base, -.5), 1.8)
                o += P(f'M{cx - rr + 6},{250 + k * 14} Q{cx},{218 + k * 14} {cx + rr - 6},{250 + k * 14}', stroke=t, sw=1.1, op=.55)
        # rivets
        for x in (110, 190):
            o += C(x, 256, 2.2, t, .8)
        return o

    def coat(self):
        d2, t = self.suit2, self.trim
        under = self.c.get('under', '#d8d8d8')
        o = P('M128,218 L150,226 L172,218 L168,400 L132,400 Z', under)
        o += P('M132,226 L150,236 L168,226', stroke=shade(under, -.3), sw=1.5)
        if self.c.get('tie'):
            o += P('M146,236 L154,236 L158,330 L150,342 L142,330 Z', self.c['tie'])
        # lapels
        o += P('M128,218 L104,236 L120,262 L112,272 L140,360 L150,400 L132,400 Z', shade(self.suit, .1), shade(self.suit, -.5), 1.6)
        o += P('M172,218 L196,236 L180,262 L188,272 L160,360 L150,400 L168,400 Z', shade(self.suit, -.05), shade(self.suit, -.5), 1.6)
        o += P('M108,238 L120,262 L114,272', stroke=t, sw=1, op=.5)
        o += C(124, 330, 3, t, .8) + C(124, 365, 3, t, .8)
        return o

    def robe(self):
        d2, t = self.suit2, self.trim
        o = P('M100,226 C130,260 140,300 150,400 L118,400 C112,320 96,270 72,240 Z', shade(self.suit, .08))
        o += P('M200,226 C170,260 160,300 150,400 L182,400 C188,320 204,270 228,240 Z', shade(self.suit, -.08))
        o += P('M100,226 C130,260 140,300 150,400 M200,226 C170,260 160,300 150,400', stroke=t, sw=4, op=.85)
        o += P('M100,226 C130,260 140,300 150,400 M200,226 C170,260 160,300 150,400', stroke=shade(t, -.4), sw=1, op=.7)
        for x in (70, 90, 210, 230):
            o += P(f'M{x},280 C{x + 4},320 {x - 4},360 {x + 2},400', stroke=d2, sw=2, op=.6)
        return o

    def tech(self):
        d2, t, g = self.suit2, self.trim, self.glow
        o = self.suit_lines()
        o += P('M110,250 L150,262 L190,250 L196,284 L150,300 L104,284 Z', shade(self.suit, .1), shade(self.suit, -.5), 1.5)
        o += C(150, 280, 10, g, .95) + C(150, 280, 18, g, .25) + C(150, 280, 4, '#ffffff')
        o += P('M60,300 L100,300 L112,320 M240,300 L200,300 L188,320', stroke=g, sw=1.5, op=.8)
        o += P('M70,350 L120,350 M230,350 L180,350', stroke=g, sw=1.2, op=.5)
        return o

    def cape(self):
        s, c = self.s, self.c
        col = c['cape']
        lin = c.get('capein', shade(col, -.45))
        d = 'M96,226 C60,250 20,300 -10,400 L310,400 C280,300 240,250 204,226 Z'
        s.add(P(d, s.lin([(0, shade(col, .05)), (1, shade(col, -.45))])))
        # folds
        s.add(P('M60,280 C50,320 30,360 20,400 M240,280 C250,320 270,360 280,400 M30,330 C26,360 10,380 0,400', stroke=shade(col, -.55), sw=3, op=.6))
        if c.get('capecollar', True):
            cc = 'M104,236 C92,200 98,178 112,168 L124,206 Z'
            s.add(P(cc, lin, shade(col, -.6), 1.5) + P(cc, lin, shade(col, -.6), 1.5, extra=' transform="translate(300 0) scale(-1 1)"'))
            s.add(P('M112,168 L124,206', stroke=self.rim, sw=1.2, op=.5))

    def neck(self):
        s = self.s
        sk = self.skin
        d = f'M{CX - 14},185 L{CX + 14},185 L{CX + 17},222 Q{CX},232 {CX - 17},222 Z'
        if self.build == 'hulk':
            d = f'M{CX - 22},185 L{CX + 22},185 L{CX + 30},212 Q{CX},224 {CX - 30},212 Z'
        cov = self.c.get('neck') or ('#0a0a10' if self.c.get('head') in ('void','robot','skull') else None)
        col = cov or sk
        s.add(P(d, shade(col, -.25)))
        s.add(P(f'M{CX - 16},196 Q{CX},212 {CX + 16},196 L{CX + 16},186 L{CX - 16},186 Z', shade(col, -.5), op=.6))

    # ---------- head ----------
    def head(self):
        s, c = self.s, self.c
        hp = self.hp
        kind = c.get('head', 'human')
        sk = self.skin
        if kind in ('robot', 'skull', 'mirror', 'void', 'beast'):
            return self.special_head(kind)
        # ears
        ear = f'M{CX - self.w - 1},146 C{CX - self.w - 9},140 {CX - self.w - 9},166 {CX - self.w + 1},170 Z'
        if not c.get('noears'):
            s.add(P(ear, shade(sk, -.15)) + P(ear, shade(sk, -.35), extra=' transform="translate(300 0) scale(-1 1)"'))
        s.add(P(hp, s.lin([(0, shade(sk, .1)), (1, shade(sk, -.12))])))
        clip = s.clip(f'<path d="{hp}"/>')
        sh = '#1a0f14'
        inner = ''
        # form shadow: right side + under cheekbone + eye sockets + jaw
        inner += R(CX - 40, HT - 20, 110, 130, s.lin([(0, sh, 0), (.45, sh, 0), (.75, sh, .2), (1, sh, .34)], CX - 40, 0, CX + 40, 0, 'userSpaceOnUse'))
        inner += P(f'M{CX - 26},160 C{CX - 18},172 {CX - 14},176 {CX - 10},186 L{CX - 30},186 Z', sh, op=.18)
        inner += P(f'M{CX + 26},160 C{CX + 18},172 {CX + 14},176 {CX + 10},186 L{CX + 30},186 Z', sh, op=.18)
        inner += E(CX - 12, 147, 13, 7, sh, .2) + E(CX + 12, 147, 13, 7, sh, .28)
        inner += P(f'M{CX - 20},188 Q{CX},204 {CX + 20},188 L{CX + 30},210 L{CX - 30},210 Z', sh, op=.25)
        # key-light highlights
        inner += P(f'M{CX - 18},118 C{CX - 22},124 {CX - 24},132 {CX - 23},140', stroke='#ffffff', sw=5, op=.13)
        inner += E(CX - 17, 162, 6, 3, '#ffffff', .12)
        # rim light on far cheek
        inner += P(f'M{CX + self.w},128 C{CX + self.w + 2},150 {CX + self.w - 2},166 {CX + self.jaw * self.w},176', stroke=self.rim, sw=3, op=.7)
        if c.get('stubble'):
            inner += P(f'M{CX - self.w * self.jaw - 1},172 L{CX - self.chin - 2},192 Q{CX},200 {CX + self.chin + 2},192 L{CX + self.w * self.jaw + 1},172 C{CX + 14},186 {CX - 14},186 {CX - self.w * self.jaw - 1},172 Z', c.get('stubble'), op=.35)
        if c.get('beard'):
            bc = c.get('beardc', self.hairc)
            inner += P(f'M{CX - self.w - 2},160 C{CX - self.w},186 {CX - 14},204 {CX},206 C{CX + 14},204 {CX + self.w},186 {CX + self.w + 2},160 '
                       f'C{CX + 18},180 {CX + 10},176 {CX},178 C{CX - 10},176 {CX - 18},180 {CX - self.w - 2},160 Z', bc)
        if c.get('scar'):
            inner += P(f'M{CX - 20},132 L{CX - 8},168', stroke=shade(sk, -.45), sw=2.2) + P(f'M{CX - 16},140 L{CX - 11},138 M{CX - 14},150 L{CX - 9},148 M{CX - 12},160 L{CX - 7},158', stroke=shade(sk, -.45), sw=1.2)
        if c.get('facepaint'):
            inner += c['facepaint']
        s.add(G(inner, f' clip-path="{clip}"'))
        s.add(P(hp, stroke='#07060a', sw=2.2, op=.85))

    def face(self):
        s, c = self.s, self.c
        if c.get('head', 'human') in ('robot', 'skull', 'mirror', 'void', 'beast'):
            return
        sk = self.skin
        expr = c.get('expr', 'stern')
        mask = c.get('mask')
        line = '#120c10'
        # brows: angle by expression
        bi = {'stern': 4, 'snarl': 7, 'smirk': 2, 'calm': 0, 'cold': 3, 'manic': -3, 'grin': 1, 'sad': -4}[expr]
        bthick = 4.2 if not self.fem else 3.0
        browc = c.get('browc', self.hairc)
        if mask == 'domino':
            mc = c.get('maskc', '#111')
            d = f'M{CX - 33},140 C{CX - 26},132 {CX - 10},133 {CX},140 C{CX + 10},133 {CX + 26},132 {CX + 33},140 C{CX + 30},152 {CX + 22},160 {CX + 10},158 Q{CX},152 {CX - 10},158 C{CX - 22},160 {CX - 30},152 {CX - 33},140 Z'
            s.add(P(d, mc) + P(d, stroke=self.rim, sw=1, op=.4))
        if mask in ('domino', 'cowl', 'visor'):
            lens = c.get('lens', '#f4fbff')
            for side in (-1, 1):
                x = CX + side * 13
                d = f'M{x - side * 9},{148 - bi * .2} Q{x},{144 - bi * .5} {x + side * 9},{140 + bi * .4} Q{x + side * 4},{151} {x - side * 9},{148 - bi * .2} Z'
                s.add(P(d, lens) + P(d, stroke=lens, sw=3, op=.25))
        else:
            for side in (-1, 1):
                x = CX + side * 12.5
                ey = 148
                open_ = {'manic': 4.6, 'sad': 3.6, 'calm': 3.2}.get(expr, 2.6)
                # almond eye
                outer, inner_ = x + side * 9, x - side * 7.5
                d = f'M{inner_},{ey + .5} Q{x},{ey - open_ - 1.5} {outer},{ey - 1.5} Q{x},{ey + open_ - .5} {inner_},{ey + .5} Z'
                eyec = c.get('eyewhite', '#efe8e2')
                s.add(P(d, eyec))
                irc = c.get('iris', '#3b2a1e')
                cl = s.clip(f'<path d="{d}"/>')
                s.add(G(C(x + side * .5, ey - .6, 3.3, irc) + C(x + side * .5, ey - .6, 1.6, '#050505') + C(x - .8, ey - 1.8, .9, '#ffffff', .9), f' clip-path="{cl}"'))
                if c.get('glow_eyes'):
                    s.add(P(d, c['glow_eyes']) + P(d, stroke=c['glow_eyes'], sw=4, op=.35))
                # upper lid line (thick), lashes for fem
                s.add(P(f'M{inner_ - side * 1},{ey + .4} Q{x},{ey - open_ - 2.2} {outer + side * 1.5},{ey - 2.2}', stroke=line, sw=2.2 if not self.fem else 2.6))
                if self.fem:
                    s.add(P(f'M{outer},{ey - 2} L{outer + side * 4},{ey - 4.5}', stroke=line, sw=1.6))
                s.add(P(f'M{inner_ + side * 2},{ey + 2.6} Q{x},{ey + open_ + .6} {outer - side * 2},{ey + .8}', stroke=shade(sk, -.4), sw=1, op=.7))
        # brows
        if mask != 'cowl' and mask != 'visor' and not c.get('nobrows'):
            for side in (-1, 1):
                x0, x1 = CX + side * 5, CX + side * 23
                y0, y1 = 138 + bi * .55, 135 - bi * .35
                d = f'M{x0},{y0} Q{(x0 + x1) / 2},{(y0 + y1) / 2 - 3} {x1},{y1} L{x1 - side * 1},{y1 + bthick * .6} Q{(x0 + x1) / 2},{(y0 + y1) / 2 + bthick - 2} {x0},{y0 + bthick} Z'
                s.add(P(d, browc))
        # nose
        if mask not in ('visor',) and not c.get('nonose'):
            s.add(P(f'M{CX + 1},152 C{CX + 3},162 {CX + 5},168 {CX + 5},172', stroke=shade(sk, -.42), sw=1.6))
            s.add(P(f'M{CX - 6},173 Q{CX},177 {CX + 7},172 Q{CX + 3},175 {CX - 6},173 Z', shade(sk, -.45)))
            s.add(E(CX - 3, 170, 3, 1.4, '#ffffff', .15))
        # mouth
        my = 184
        mw = 9 if not self.fem else 8
        lipc = c.get('lip', shade(sk, -.35))
        if c.get('mouthguard'):
            s.add(P(f'M{CX - 20},176 L{CX + 20},176 L{CX + 14},198 Q{CX},204 {CX - 14},198 Z', c['mouthguard'], shade(c['mouthguard'], -.5), 1.5))
            for k in range(-2, 3):
                s.add(P(f'M{CX + k * 6},180 L{CX + k * 5},196', stroke=shade(c['mouthguard'], -.5), sw=1.2))
            return
        if expr in ('smirk',):
            s.add(P(f'M{CX - mw},{my + 1} Q{CX},{my + 2} {CX + mw + 2},{my - 3}', stroke=line, sw=2))
            s.add(P(f'M{CX + mw + 1},{my - 4} Q{CX + mw + 4},{my - 3} {CX + mw + 3},{my}', stroke=line, sw=1.2, op=.7))
        elif expr in ('snarl',):
            d = f'M{CX - mw - 2},{my} Q{CX},{my - 5} {CX + mw + 2},{my} Q{CX},{my + 7} {CX - mw - 2},{my} Z'
            s.add(P(d, '#2a0c10') + P(f'M{CX - mw},{my - 1} L{CX + mw},{my - 1} L{CX + mw - 2},{my + 1.5} L{CX - mw + 2},{my + 1.5} Z', '#f2ede4') + P(d, stroke=line, sw=1.6))
        elif expr in ('grin', 'manic'):
            ww = mw + 6
            d = f'M{CX - ww},{my - 4} Q{CX},{my + 1} {CX + ww},{my - 4} Q{CX},{my + 12} {CX - ww},{my - 4} Z'
            s.add(P(d, '#f2ede4') + P(f'M{CX - ww + 2},{my - 1} Q{CX},{my + 3} {CX + ww - 2},{my - 1}', stroke=line, sw=.8, op=.6) + P(d, stroke=line, sw=1.8))
            for k in range(-3, 4):
                s.add(P(f'M{CX + k * 3.2},{my - 1} L{CX + k * 3.2},{my + 4}', stroke=line, sw=.6, op=.5))
        elif expr == 'sad':
            s.add(P(f'M{CX - mw},{my + 1} Q{CX},{my - 2} {CX + mw},{my + 1}', stroke=line, sw=1.8))
        else:  # stern / calm / cold
            s.add(P(f'M{CX - mw},{my} Q{CX},{my + (1 if expr == "calm" else -0.5)} {CX + mw},{my}', stroke=line, sw=2))
        s.add(P(f'M{CX - 5},{my + 5} Q{CX},{my + 7} {CX + 5},{my + 5}', stroke=lipc, sw=1.6, op=.6))
        if c.get('lipc'):
            s.add(P(f'M{CX - mw},{my} Q{CX - 3},{my - 3} {CX},{my - 1.5} Q{CX + 3},{my - 3} {CX + mw},{my} Q{CX},{my + 5} {CX - mw},{my} Z', c['lipc'], op=.9))

    def special_head(self, kind):
        s, c = self.s, self.c
        g = self.glow
        if kind == 'robot':
            m = c.get('metal', '#8d97a8')
            hp = f'M{CX - 30},112 L{CX + 30},112 L{CX + 36},140 L{CX + 32},180 L{CX + 16},198 L{CX - 16},198 L{CX - 32},180 L{CX - 36},140 Z'
            s.add(P(hp, s.lin([(0, shade(m, .25)), (1, shade(m, -.4))]), '#06070b', 2.2))
            s.add(P(f'M{CX + 2},112 L{CX + 30},112 L{CX + 36},140 L{CX + 32},180 L{CX + 16},198 L{CX + 2},198 Z', '#000', op=.14))
            s.add(P(f'M{CX - 28},140 L{CX + 28},140 L{CX + 24},158 L{CX - 24},158 Z', '#07090f'))
            s.add(P(f'M{CX - 24},146 L{CX + 24},146 L{CX + 21},153 L{CX - 21},153 Z', g) + P(f'M{CX - 24},146 L{CX + 24},146', stroke='#fff', sw=1, op=.8))
            s.add(R(CX - 60, 140, 120, 16, g, .12))
            for k in range(5):
                s.add(R(CX - 12 + k * 5, 176, 2.4, 12, '#0a0c12', .8))
            s.add(P(f'M{CX - 36},132 L{CX - 46},128 L{CX - 46},160 L{CX - 34},158 Z M{CX + 36},132 L{CX + 46},128 L{CX + 46},160 L{CX + 34},158 Z', shade(m, -.3), '#06070b', 1.5))
            s.add(P(f'M{CX + 32},116 L{CX + 36},140 L{CX + 32},180', stroke=self.rim, sw=2, op=.7))
            if c.get('antenna'):
                s.add(P(f'M{CX + 20},112 L{CX + 28},84', stroke=shade(m, -.2), sw=3) + C(CX + 28, 82, 4, g))
        elif kind == 'skull':
            b = c.get('bone', '#e9e3d4')
            hp = f'M{CX},106 C{CX + 34},106 {CX + 38},134 {CX + 34},162 L{CX + 24},178 L{CX + 20},198 L{CX - 20},198 L{CX - 24},178 L{CX - 34},162 C{CX - 38},134 {CX - 34},106 {CX},106 Z'
            s.add(P(hp, s.lin([(0, b), (1, shade(b, -.4))]), '#06070b', 2.2))
            s.add(P(f'M{CX + 4},106 C{CX + 34},106 {CX + 38},134 {CX + 34},162 L{CX + 24},178 L{CX + 20},198 L{CX + 4},198 Z', '#000', op=.22))
            for side in (-1, 1):
                s.add(P(f'M{CX + side * 4},146 C{CX + side * 6},134 {CX + side * 26},134 {CX + side * 26},148 C{CX + side * 24},160 {CX + side * 8},162 {CX + side * 4},146 Z', '#07070b'))
                s.add(C(CX + side * 15, 149, 3.2, g) + C(CX + side * 15, 149, 7, g, .3))
            s.add(P(f'M{CX},158 L{CX - 5},172 L{CX + 5},172 Z', '#07070b'))
            for k in range(-3, 4):
                s.add(R(CX + k * 5 - 2, 182, 4, 10, b, extra=' stroke="#07070b" stroke-width="1.2"'))
            s.add(P(f'M{CX - 18},128 L{CX - 8},136 L{CX - 12},144', stroke='#07070b', sw=1.2, op=.7))
        elif kind == 'mirror':
            m = '#bfd3e6'
            hp = head_path(self.w, .8, 9)
            s.add(P(hp, s.lin([(0, '#f4fbff'), (.45, m), (.5, '#5b6f88'), (1, '#20283a')], 0, 0, 1, 1), '#06070b', 2.2))
            s.add(P(f'M{CX - 20},116 L{CX - 4},200 M{CX + 6},110 L{CX + 22},190', stroke='#ffffff', sw=3, op=.45))
            s.add(P(f'M{CX - 14},146 L{CX - 2},150 M{CX + 14},146 L{CX + 2},150', stroke=g, sw=3) + P(f'M{CX - 14},146 L{CX - 2},150 M{CX + 14},146 L{CX + 2},150', stroke=g, sw=8, op=.25))
            s.add(P(f'M{CX - 10},140 L{CX + 6},158 L{CX - 2},176 M{CX + 6},158 L{CX + 18},162', stroke='#0a0d14', sw=1.2, op=.6))
        elif kind == 'void':
            # face lost in hood shadow: just eyes
            s.add(P(head_path(self.w, .8, 10), '#05050a'))
            ex = c.get('voideyes', 2)
            if ex == 1:
                s.add(E(CX, 150, 13, 7, g, .9) + E(CX, 150, 26, 14, g, .2) + C(CX, 150, 3.5, '#05050a'))
            else:
                for side in (-1, 1):
                    s.add(P(f'M{CX + side * 4},150 L{CX + side * 20},144 L{CX + side * 18},152 Z', g) + E(CX + side * 12, 149, 14, 8, g, .2))
        elif kind == 'beast':
            sk = self.skin
            hp = (f'M{CX},104 C{CX + 30},104 {CX + 40},124 {CX + 40},146 C{CX + 42},166 {CX + 34},176 {CX + 30},190 '
                  f'L{CX + 14},204 Q{CX},210 {CX - 14},204 L{CX - 30},190 C{CX - 34},176 {CX - 42},166 {CX - 40},146 C{CX - 40},124 {CX - 30},104 {CX},104 Z')
            s.add(P(hp, s.lin([(0, shade(sk, .12)), (1, shade(sk, -.25))]), '#06070b', 2.2))
            cl = s.clip(f'<path d="{hp}"/>')
            s.add(G(P(f'M{CX + 4},100 C{CX + 8},140 {CX + 2},170 {CX + 6},214 L{CX + 50},214 L{CX + 50},100 Z', '#0a0608', op=.32)
                    + E(CX - 13, 148, 14, 8, '#0a0608', .35) + E(CX + 13, 148, 14, 8, '#0a0608', .4)
                    + P(f'M{CX - 36},124 C{CX - 20},132 {CX - 10},132 {CX},128 C{CX + 10},132 {CX + 20},132 {CX + 36},124 L{CX + 36},136 C{CX + 20},142 {CX - 20},142 {CX - 36},136 Z', shade(sk, -.35))
                    + P(f'M{CX + 38},140 C{CX + 40},160 {CX + 34},178 {CX + 28},190', stroke=self.rim, sw=3, op=.6), f' clip-path="{cl}"'))
            ge = c.get('glow_eyes', '#ffcf3a')
            for side in (-1, 1):
                d = f'M{CX + side * 5},149 L{CX + side * 21},142 L{CX + side * 18},152 Z'
                s.add(P(d, ge) + P(d, stroke=ge, sw=4, op=.3))
            s.add(P(f'M{CX - 10},162 L{CX + 10},162 L{CX + 6},172 L{CX - 6},172 Z', shade(sk, -.5)))
            d = f'M{CX - 20},184 Q{CX},178 {CX + 20},184 Q{CX},198 {CX - 20},184 Z'
            s.add(P(d, '#1a060a') + P(f'M{CX - 16},183 L{CX - 12},192 L{CX - 9},182 Z M{CX + 16},183 L{CX + 12},192 L{CX + 9},182 Z', '#f0e8d8') + P(d, stroke='#06070b', sw=1.5))
            if c.get('tusks'):
                s.add(P(f'M{CX - 18},190 C{CX - 26},180 {CX - 26},168 {CX - 22},162 C{CX - 20},172 {CX - 16},180 {CX - 12},188 Z', '#f0e8d8', '#06070b', 1.2))
                s.add(P(f'M{CX + 18},190 C{CX + 26},180 {CX + 26},168 {CX + 22},162 C{CX + 20},172 {CX + 16},180 {CX + 12},188 Z', '#f0e8d8', '#06070b', 1.2))

    # ---------- hair & headgear ----------
    def hair_back(self):
        s, c = self.s, self.c
        h = self.hairc
        st = c['hair']
        if st == 'long':
            d = f'M{CX - 36},120 C{CX - 50},170 {CX - 50},230 {CX - 64},262 L{CX - 20},250 L{CX + 20},250 L{CX + 64},262 C{CX + 50},230 {CX + 50},170 {CX + 36},120 Z'
        elif st == 'braids':
            d = f'M{CX - 34},124 C{CX - 44},180 {CX - 40},240 {CX - 50},290 L{CX - 30},290 L{CX - 26},200 L{CX + 26},200 L{CX + 30},290 L{CX + 50},290 C{CX + 40},240 {CX + 44},180 {CX + 34},124 Z'
        elif st == 'ponytail':
            d = f'M{CX + 20},112 C{CX + 70},110 {CX + 80},170 {CX + 70},250 C{CX + 60},210 {CX + 50},170 {CX + 26},140 Z'
        elif st == 'mane':
            d = (f'M{CX},84 C{CX + 40},80 {CX + 70},110 {CX + 66},150 C{CX + 80},190 {CX + 64},230 {CX + 74},262 L{CX - 74},262 '
                 f'C{CX - 64},230 {CX - 80},190 {CX - 66},150 C{CX - 70},110 {CX - 40},80 {CX},84 Z')
        else:  # wild
            d = (f'M{CX - 40},112 L{CX - 62},126 L{CX - 50},140 L{CX - 70},160 L{CX - 50},170 L{CX - 64},196 L{CX - 40},200 L{CX - 46},228 L{CX - 20},210 '
                 f'L{CX + 20},210 L{CX + 46},228 L{CX + 40},200 L{CX + 64},196 L{CX + 50},170 L{CX + 70},160 L{CX + 50},140 L{CX + 62},126 L{CX + 40},112 Z')
        s.add(P(d, s.lin([(0, shade(h, .1)), (1, shade(h, -.35))]), '#05060a', 1.8))
        s.add(P(d, stroke=self.rim, sw=2, op=.35))
        if st == 'braids':
            for x in (-40, 40):
                for k in range(6):
                    s.add(E(CX + x * (1 + k * .04), 210 + k * 13, 8, 6, shade(h, -.1 - (k % 2) * .15), extra=' stroke="#05060a" stroke-width="1"'))

    def headgear(self):
        s, c = self.s, self.c
        h = self.hairc
        st = c.get('hair')
        hl = shade(h, .35)
        # ---- front hair ----
        if st and c.get('head', 'human') == 'human' and c.get('mask') not in ('cowl', 'helmet'):
            if st == 'short':
                d = f'M{CX - 31},140 C{CX - 34},104 {CX - 12},94 {CX + 4},96 C{CX + 26},96 {CX + 36},110 {CX + 31},140 C{CX + 28},124 {CX + 22},116 {CX + 12},114 C{CX - 2},120 {CX - 18},118 {CX - 24},126 Z'
            elif st == 'swept':
                d = f'M{CX - 32},142 C{CX - 38},100 {CX - 10},84 {CX + 16},90 C{CX + 40},96 {CX + 40},118 {CX + 32},140 C{CX + 30},126 {CX + 26},118 {CX + 18},116 C{CX + 4},126 {CX - 14},130 {CX - 28},134 Z'
            elif st == 'buzz':
                d = f'M{CX - 30},132 C{CX - 32},108 {CX - 14},102 {CX},102 C{CX + 14},102 {CX + 32},108 {CX + 30},132 C{CX + 24},116 {CX - 24},116 {CX - 30},132 Z'
            elif st == 'mohawk':
                d = f'M{CX - 10},128 L{CX - 14},76 L{CX - 4},92 L{CX},68 L{CX + 6},90 L{CX + 16},78 L{CX + 12},128 Z'
                s.add(P(f'M{CX - 30},132 C{CX - 32},108 {CX - 14},102 {CX},102 C{CX + 14},102 {CX + 32},108 {CX + 30},132 C{CX + 24},116 {CX - 24},116 {CX - 30},132 Z', shade(h, -.3), op=.5))
            elif st == 'spiky':
                d = f'M{CX - 32},140 L{CX - 46},104 L{CX - 26},108 L{CX - 30},80 L{CX - 10},98 L{CX},70 L{CX + 10},96 L{CX + 30},78 L{CX + 26},106 L{CX + 46},100 L{CX + 32},140 C{CX + 26},120 {CX + 12},112 {CX},116 C{CX - 12},112 {CX - 26},120 {CX - 32},140 Z'
            elif st == 'bun':
                s.add(C(CX + 4, 92, 14, h, extra=' stroke="#05060a" stroke-width="1.6"'))
                d = f'M{CX - 31},140 C{CX - 34},104 {CX - 12},98 {CX},98 C{CX + 12},98 {CX + 34},104 {CX + 31},140 C{CX + 26},118 {CX + 10},110 {CX},112 C{CX - 10},110 {CX - 26},118 {CX - 31},140 Z'
            elif st in ('long', 'braids', 'ponytail', 'mane', 'wild'):
                d = f'M{CX - 34},170 C{CX - 40},104 {CX - 12},92 {CX + 6},94 C{CX + 32},96 {CX + 42},120 {CX + 34},168 C{CX + 30},140 {CX + 26},124 {CX + 14},118 C{CX + 2},132 {CX - 18},128 {CX - 26},136 Z'
                if c.get('fringe') == 'side':
                    d = f'M{CX - 34},170 C{CX - 40},104 {CX - 12},92 {CX + 6},94 C{CX + 32},96 {CX + 42},120 {CX + 34},168 C{CX + 30},140 {CX + 28},126 {CX + 20},116 C{CX + 4},120 {CX - 6},136 {CX - 26},150 Z'
            elif st == 'bald':
                d = ''
                s.add(P(f'M{CX - 18},112 C{CX - 10},106 {CX + 4},106 {CX + 10},110', stroke='#ffffff', sw=3, op=.18))
            else:
                d = ''
            if d:
                s.add(P(d, s.lin([(0, hl), (.4, h), (1, shade(h, -.3))]), '#05060a', 1.6))
                s.add(P(d, stroke=self.rim, sw=1.6, op=.4, extra=' stroke-dasharray="0 60 300"'))
                s.add(P(f'M{CX - 18},108 C{CX - 8},102 {CX + 6},102 {CX + 16},106', stroke='#ffffff', sw=2, op=.22))
        if c.get('streak'):
            s.add(P(f'M{CX + 8},96 C{CX + 22},100 {CX + 30},118 {CX + 30},140', stroke=c['streak'], sw=4))
        m = c.get('mask')
        mc = c.get('maskc', '#121318')
        if m == 'cowl':
            d = (f'M{CX - 34},176 C{CX - 38},140 {CX - 36},110 {CX - 28},100 L{CX - 30},{c.get("ears", 70)} L{CX - 16},96 C{CX - 6},92 {CX + 6},92 {CX + 16},96 '
                 f'L{CX + 30},{c.get("ears", 70)} L{CX + 28},100 C{CX + 36},110 {CX + 38},140 {CX + 34},176 C{CX + 26},168 {CX + 18},164 {CX + 10},166 '
                 f'C{CX + 6},170 {CX + 4},172 {CX},172 C{CX - 4},172 {CX - 6},170 {CX - 10},166 C{CX - 18},164 {CX - 26},168 {CX - 34},176 Z')
            if c.get('ears') is False:
                d = (f'M{CX - 34},176 C{CX - 38},140 {CX - 36},96 {CX},94 C{CX + 36},96 {CX + 38},140 {CX + 34},176 C{CX + 26},168 {CX + 18},164 {CX + 10},166 '
                     f'C{CX + 6},170 {CX + 4},172 {CX},172 C{CX - 4},172 {CX - 6},170 {CX - 10},166 C{CX - 18},164 {CX - 26},168 {CX - 34},176 Z')
            s.add(P(d, s.lin([(0, shade(mc, .25)), (1, shade(mc, -.2))]), '#04050a', 2))
            s.add(P(f'M{CX + 4},94 C{CX + 36},96 {CX + 38},140 {CX + 34},176 C{CX + 26},168 {CX + 18},164 {CX + 10},166 L{CX + 4},120 Z', '#000', op=.28))
            s.add(P(f'M{CX - 26},110 C{CX - 30},126 {CX - 30},146 {CX - 28},160', stroke='#ffffff', sw=2.5, op=.18))
            s.add(P(f'M{CX + 34},110 C{CX + 38},140 {CX + 36},160 {CX + 34},176', stroke=self.rim, sw=2.2, op=.7))
            lens = c.get('lens', '#f4fbff')
            for side in (-1, 1):
                x = CX + side * 13
                dd = f'M{x - side * 9},148 L{x + side * 9},140 Q{x + side * 6},152 {x - side * 9},150 Z'
                s.add(P(dd, lens) + P(dd, stroke=lens, sw=4, op=.3))
        elif m == 'helmet':
            d = (f'M{CX - 36},186 C{CX - 40},140 {CX - 38},100 {CX},94 C{CX + 38},100 {CX + 40},140 {CX + 36},186 L{CX + 20},196 L{CX - 20},196 Z')
            s.add(P(d, s.lin([(0, shade(mc, .35)), (.5, mc), (1, shade(mc, -.35))]), '#04050a', 2))
            s.add(P(f'M{CX + 3},94 C{CX + 38},100 {CX + 40},140 {CX + 36},186 L{CX + 20},196 L{CX + 3},196 Z', '#000', op=.25))
            s.add(P(f'M{CX},94 L{CX},196', stroke=shade(mc, -.5), sw=1.5))
            vis = c.get('visor', 'T')
            if vis == 'T':
                s.add(P(f'M{CX - 30},142 L{CX + 30},142 L{CX + 30},152 L{CX + 6},152 L{CX + 6},186 L{CX - 6},186 L{CX - 6},152 L{CX - 30},152 Z', '#06070c'))
                s.add(P(f'M{CX - 26},146 L{CX + 26},146', stroke=self.glow, sw=3) + P(f'M{CX - 26},146 L{CX + 26},146', stroke=self.glow, sw=9, op=.25))
            else:
                s.add(P(f'M{CX - 32},138 Q{CX},128 {CX + 32},138 L{CX + 28},160 Q{CX},152 {CX - 28},160 Z', self.glow, op=.9) + P(f'M{CX - 28},142 Q{CX},134 {CX + 10},138', stroke='#ffffff', sw=2, op=.6))
            s.add(P(f'M{CX - 30},110 C{CX - 34},130 {CX - 34},150 {CX - 32},170', stroke='#ffffff', sw=3, op=.25))
            s.add(P(f'M{CX + 36},120 C{CX + 39},150 {CX + 38},170 {CX + 36},186', stroke=self.rim, sw=2.2, op=.7))
            if c.get('crest'):
                s.add(P(f'M{CX - 4},96 L{CX},56 L{CX + 4},96 Z', c['crest'], '#04050a', 1.2))
                s.add(P(f'M{CX - 3},96 C{CX - 10},70 {CX - 4},52 {CX + 8},40 C{CX + 4},60 {CX + 10},80 {CX + 5},96 Z', c['crest'], '#04050a', 1.2))
            if c.get('fins'):
                for side in (-1, 1):
                    s.add(P(f'M{CX + side * 34},150 L{CX + side * 62},118 L{CX + side * 38},132 Z', self.trim, '#04050a', 1.4))
        if c.get('crown'):
            cc = c.get('crownc', '#d8a24a')
            d = f'M{CX - 32},118 L{CX - 36},86 L{CX - 20},104 L{CX - 12},76 L{CX},100 L{CX + 12},76 L{CX + 20},104 L{CX + 36},86 L{CX + 32},118 Q{CX},108 {CX - 32},118 Z'
            if c['crown'] == 'spikes':
                d = f'M{CX - 32},118 L{CX - 44},70 L{CX - 22},104 L{CX - 14},54 L{CX},98 L{CX + 14},54 L{CX + 22},104 L{CX + 44},70 L{CX + 32},118 Q{CX},108 {CX - 32},118 Z'
            elif c['crown'] == 'circlet':
                d = f'M{CX - 32},124 Q{CX},112 {CX + 32},124 L{CX + 32},130 Q{CX},118 {CX - 32},130 Z'
            s.add(P(d, s.lin([(0, shade(cc, .35)), (1, shade(cc, -.35))]), '#05060a', 1.6))
            s.add(C(CX, 112 if c['crown'] != 'circlet' else 121, 4, c.get('gem', self.glow), extra=' stroke="#05060a" stroke-width="1"'))
        if c.get('horns'):
            hc = c.get('hornc', '#e7dcc4')
            big = c['horns'] == 'big'
            for side in (-1, 1):
                if big:
                    d = f'M{CX + side * 24},112 C{CX + side * 44},104 {CX + side * 62},84 {CX + side * 58},44 C{CX + side * 72},76 {CX + side * 64},112 {CX + side * 32},128 Z'
                else:
                    d = f'M{CX + side * 20},110 C{CX + side * 28},96 {CX + side * 30},84 {CX + side * 26},70 C{CX + side * 38},86 {CX + side * 38},104 {CX + side * 28},120 Z'
                s.add(P(d, s.lin([(0, shade(hc, .2)), (1, shade(hc, -.45))]), '#05060a', 1.6))
                for k in range(3):
                    s.add(P(f'M{CX + side * (30 + k * 8)},{108 - k * 12} l{side * 8},-3', stroke='#05060a', sw=1, op=.5))
        if c.get('goggles'):
            gc = c['goggles']
            s.add(P(f'M{CX - 34},132 L{CX + 34},132', stroke='#1a1a1f', sw=5))
            for side in (-1, 1):
                s.add(C(CX + side * 14, 132, 11, '#1a1a1f') + C(CX + side * 14, 132, 8, gc) + E(CX + side * 14 - 3, 129, 3, 2, '#fff', .7))
        if c.get('monocle'):
            s.add(C(CX + 13, 148, 9, 'none', extra=f' stroke="{c["monocle"]}" stroke-width="2.4"') + C(CX + 13, 148, 8, c.get('glow'), .25) + P(f'M{CX + 22},150 C{CX + 30},170 {CX + 26},200 {CX + 34},230', stroke=c['monocle'], sw=1))
        if c.get('eyepatch'):
            s.add(P(f'M{CX - 30},132 L{CX + 30},152', stroke='#111', sw=2) + E(CX - 12, 147, 10, 8, '#111'))
        if c.get('cyber_eye'):
            s.add(C(CX - 12.5, 147, 7, '#2a2e36', extra=' stroke="#05060a" stroke-width="1.5"') + C(CX - 12.5, 147, 3.5, c['cyber_eye']) + C(CX - 12.5, 147, 9, c['cyber_eye'], .25)
                  + P(f'M{CX - 20},150 L{CX - 28},158 L{CX - 28},172', stroke='#4a505c', sw=1.6))
        if c.get('halo_ring'):
            s.add(E(CX, 92, 34, 8, 'none', extra=f' stroke="{c["halo_ring"]}" stroke-width="3"') + E(CX, 92, 34, 8, 'none', extra=f' stroke="{c["halo_ring"]}" stroke-width="9" opacity=".25"'))

    def hood_back(self):
        s, c = self.s, self.c
        hc = c['hood']
        d = f'M{CX - 58},240 C{CX - 64},170 {CX - 54},92 {CX},82 C{CX + 54},92 {CX + 64},170 {CX + 58},240 Z'
        s.add(P(d, s.lin([(0, shade(hc, .1)), (1, shade(hc, -.5))]), '#05060a', 2))
        s.add(P(f'M{CX - 44},230 C{CX - 48},170 {CX - 40},112 {CX},106 C{CX + 40},112 {CX + 48},170 {CX + 44},230 Z', '#05050a', op=.85))

    def hood_front(self):
        s, c = self.s, self.c
        hc = c['hood']
        d = (f'M{CX - 58},240 C{CX - 64},170 {CX - 54},92 {CX},82 C{CX + 54},92 {CX + 64},170 {CX + 58},240 L{CX + 40},250 '
             f'C{CX + 46},190 {CX + 40},120 {CX},112 C{CX - 40},120 {CX - 46},190 {CX - 40},250 Z')
        s.add(P(d, s.lin([(0, shade(hc, .2)), (1, shade(hc, -.4))]), '#05060a', 2))
        s.add(P(f'M{CX + 6},84 C{CX + 54},92 {CX + 64},170 {CX + 58},240 L{CX + 40},250 C{CX + 46},190 {CX + 40},120 {CX + 6},112 Z', '#000', op=.3))
        s.add(P(f'M{CX + 52},120 C{CX + 62},160 {CX + 62},200 {CX + 58},240', stroke=self.rim, sw=2.2, op=.6))
        if c.get('hoodtrim'):
            s.add(P(f'M{CX + 40},250 C{CX + 46},190 {CX + 40},120 {CX},112 C{CX - 40},120 {CX - 46},190 {CX - 40},250', stroke=c['hoodtrim'], sw=2.5, op=.9))

    def collar(self):
        s, c = self.s, self.c
        col = c.get('collar')
        if not col:
            return
        t = self.trim
        if col == 'high':
            d = f'M{CX - 40},230 C{CX - 34},214 {CX - 30},196 {CX - 22},182 C{CX - 18},200 {CX - 12},214 {CX},218 C{CX + 12},214 {CX + 18},200 {CX + 22},182 C{CX + 30},196 {CX + 34},214 {CX + 40},230 Q{CX},244 {CX - 40},230 Z'
            s.add(P(d, shade(self.suit2, .05), '#05060a', 1.8) + P(f'M{CX - 22},182 C{CX - 18},200 {CX - 12},214 {CX},218 C{CX + 12},214 {CX + 18},200 {CX + 22},182', stroke=t, sw=1.5, op=.7))
        elif col == 'gorget':
            for k in range(3):
                y = 206 + k * 9
                s.add(P(f'M{CX - 30 - k * 8},{y + 8} Q{CX},{y - 6} {CX + 30 + k * 8},{y + 8} L{CX + 28 + k * 8},{y + 15} Q{CX},{y + 2} {CX - 28 - k * 8},{y + 15} Z', shade(self.suit, .2 - k * .1), '#05060a', 1.4))
            s.add(P(f'M{CX - 28},212 Q{CX},200 {CX + 28},212', stroke=t, sw=1.4, op=.6))
        elif col == 'scarf':
            sc = c.get('scarfc', '#b3202e')
            s.add(P(f'M{CX - 34},222 C{CX - 28},200 {CX + 28},200 {CX + 34},222 C{CX + 20},236 {CX - 20},236 {CX - 34},222 Z', sc, '#05060a', 1.6))
            s.add(P(f'M{CX + 14},226 C{CX + 30},260 {CX + 40},300 {CX + 70},330 L{CX + 50},334 C{CX + 30},300 {CX + 20},270 {CX + 4},230 Z', shade(sc, -.15), '#05060a', 1.4))
        elif col == 'fur':
            fc = c.get('furc', '#d9d2c4')
            pts = ''.join(f'L{CX - 80 + k * 10},{214 + (8 if k % 2 else -4) + abs(k - 8) * 2} ' for k in range(17))
            s.add(P(f'M{CX - 84},236 ' + pts + f'L{CX + 84},236 Q{CX},262 {CX - 84},236 Z', fc, '#05060a', 1.4))
        elif col == 'spikes':
            for side in (-1, 1):
                for k in range(3):
                    x = CX + side * (60 + k * 22)
                    s.add(P(f'M{x - 9},{232 + k * 6} L{x + side * 8},{196 + k * 8} L{x + 9},{236 + k * 6} Z', self.trim, '#05060a', 1.4))

    # ---------- props ----------
    def back_props(self):
        s, c = self.s, self.c
        for p in c.get('props', []):
            k = p if isinstance(p, str) else p[0]
            if k == 'wings':
                wc = c.get('wingc', '#c9cfda')
                for side in (-1, 1):
                    for j in range(5):
                        a = 20 + j * 14
                        L = 150 - j * 14
                        x0, y0 = CX + side * 40, 230
                        x1 = x0 + side * L * math.cos(math.radians(a))
                        y1 = y0 - L * math.sin(math.radians(a)) + 40
                        d = f'M{x0},{y0} Q{(x0 + x1) / 2 + side * 6},{y1 - 20} {x1:.0f},{y1:.0f} Q{(x0 + x1) / 2},{(y0 + y1) / 2 + 14} {x0},{y0 + 16} Z'
                        s.add(P(d, s.lin([(0, shade(wc, .2 - j * .05)), (1, shade(wc, -.4))]), '#05060a', 1.4))
            elif k == 'batwings':
                wc = c.get('wingc', '#1a1c26')
                for side in (-1, 1):
                    d = (f'M{CX + side * 30},226 L{CX + side * 150},110 L{CX + side * 140},170 L{CX + side * 160},190 L{CX + side * 120},220 L{CX + side * 140},250 '
                         f'L{CX + side * 100},260 L{CX + side * 110},300 L{CX + side * 60},280 Z')
                    s.add(P(d, s.lin([(0, shade(wc, .15)), (1, shade(wc, -.4))]), '#05060a', 1.6))
                    s.add(P(f'M{CX + side * 30},226 L{CX + side * 140},170 M{CX + side * 30},226 L{CX + side * 120},220 M{CX + side * 30},226 L{CX + side * 100},260', stroke=self.rim, sw=1.2, op=.45))
            elif k == 'sword':
                s.add(P('M206,40 L222,46 L192,232 L180,228 Z', s.lin([(0, '#f2f6ff'), (1, '#7d8aa0')], 0, 0, 1, 0), '#05060a', 1.5) + P('M214,44 L186,230', stroke='#ffffff', sw=1, op=.7))
                s.add(P('M168,222 L204,234 L202,240 L166,228 Z', self.trim, '#05060a', 1.5) + P('M180,236 L172,276 L180,278 L188,238 Z', '#2a1d18', '#05060a', 1.2))
            elif k == 'staff':
                s.add(P('M74,20 L82,20 L90,400 L80,400 Z', s.lin([(0, '#7a5232'), (1, '#3a2414')], 0, 0, 1, 0), '#05060a', 1.4))
                s.add(C(78, 26, 13, c.get('orb', self.glow)) + C(78, 26, 26, c.get('orb', self.glow), .25) + C(74, 22, 4, '#ffffff', .8))
                s.add(P('M64,40 C62,20 70,8 78,6 C86,8 94,20 92,40', stroke=self.trim, sw=3))
            elif k == 'trident':
                s.add(P('M226,30 L232,30 L236,400 L228,400 Z', self.trim, '#05060a', 1.2))
                s.add(P('M210,60 L212,20 L218,52 L222,10 L232,52 L240,10 L244,52 L250,20 L252,60 Q231,74 210,60 Z', self.trim, '#05060a', 1.4))
            elif k == 'batons':
                for side in (-1, 1):
                    x = CX + side * 70
                    s.add(P(f'M{x - side * 40},250 L{x + side * 30},60', stroke='#1c1f28', sw=8) + P(f'M{x - side * 40},250 L{x + side * 30},60', stroke=self.glow, sw=2, op=.8) + C(x + side * 30, 60, 5, self.glow))
            elif k == 'rings':
                rc = c.get('ringc', self.glow)
                s.add(E(CX, 170, 120, 30, 'none', extra=f' stroke="{rc}" stroke-width="2" opacity=".6" transform="rotate(-14 150 170)"'))
                s.add(E(CX, 170, 132, 40, 'none', extra=f' stroke="{rc}" stroke-width="1" opacity=".35" transform="rotate(10 150 170)"'))
            elif k == 'lightning':
                r = s.rnd
                for x in (40, 260):
                    d = jag(r, x, 20, CX + (x - CX) * .4, 230, 7, 14)
                    s.add(P(d, stroke=self.glow, sw=8, op=.2) + P(d, stroke=self.glow, sw=2.5) + P(d, stroke='#fff', sw=1))
            elif k == 'tentacles':
                tc = c.get('tentc', '#3e2a5a')
                for side in (-1, 1):
                    for j in range(2):
                        x0 = CX + side * (60 + j * 30)
                        d = f'M{x0},400 C{x0 + side * 40},300 {x0 - side * 30},220 {x0 + side * 50},{120 - j * 30}'
                        s.add(P(d, stroke='#05060a', sw=24 - j * 6) + P(d, stroke=tc, sw=20 - j * 6) + P(d, stroke=shade(tc, .3), sw=4 - j, op=.6, extra=' stroke-dasharray="3 9"'))
            elif k == 'chains':
                for x in (30, 270):
                    for j in range(14):
                        s.add(E(x + (j % 2) * 2, 20 + j * 20, 6, 11, 'none', extra=f' stroke="{self.trim}" stroke-width="3" opacity=".7"'))
            elif k == 'masks':
                cols = c.get('maskcols', ['#d8d2c8', '#b23a48', '#3a8fb7', '#d8a24a', '#5fa86a'])
                for j, (mx, my, rot) in enumerate([(48, 70, -18), (250, 64, 14), (30, 190, -8), (270, 190, 10), (150, 40, 0)]):
                    col = cols[j % len(cols)]
                    s.add(G(P(f'M{mx - 18},{my - 14} C{mx - 18},{my - 26} {mx + 18},{my - 26} {mx + 18},{my - 14} L{mx + 14},{my + 14} Q{mx},{my + 26} {mx - 14},{my + 14} Z', col, '#05060a', 1.5)
                              + P(f'M{mx - 12},{my - 6} L{mx - 3},{my - 3} L{mx - 12},{my} Z M{mx + 12},{my - 6} L{mx + 3},{my - 3} L{mx + 12},{my} Z', '#05060a')
                              + P(f'M{mx - 7},{my + 10} Q{mx},{my + (5 if j % 2 else 15)} {mx + 7},{my + 10}', stroke='#05060a', sw=1.6), f' transform="rotate({rot} {mx} {my})" opacity=".92"'))
            elif k == 'gears':
                for (gx, gy, gr) in [(40, 70, 30), (260, 90, 24), (250, 210, 18)]:
                    s.add(G(emblem('gear', gx, gy, gr, shade(self.trim, -.2), shade(self.trim, -.6)), ' opacity=".7"'))
            elif k == 'drones':
                for (dx, dy) in [(50, 80), (252, 64)]:
                    s.add(E(dx, dy, 18, 8, '#2a2e38', extra=' stroke="#05060a" stroke-width="1.5"') + C(dx, dy, 4, self.glow) + P(f'M{dx - 26},{dy - 6} L{dx + 26},{dy - 6}', stroke='#9aa3b5', sw=2) + P(f'M{dx},{dy + 4} L{dx},{dy + 120}', stroke=self.glow, sw=1, op=.4))
            elif k == 'aura':
                halo(s, CX, 180, 150, self.glow, .45)
            elif k == 'smokehands':
                pass
            elif k == 'lasso':
                lc = c.get('lassoc', '#e0b15a')
                s.add(P('M40,380 C10,300 30,200 90,170 C150,140 260,150 270,220 C280,290 200,310 160,300', stroke=lc, sw=4) + P('M40,380 C10,300 30,200 90,170 C150,140 260,150 270,220 C280,290 200,310 160,300', stroke=lc, sw=12, op=.2))
            elif k == 'shield':
                pass
            elif k == 'cards':
                for j, (x, y, rot) in enumerate([(48, 100, -24), (244, 90, 18), (30, 220, -10)]):
                    s.add(G(R(x - 18, y - 26, 36, 52, '#f2eee6', extra=' rx="4" stroke="#05060a" stroke-width="1.5"') + P(star_pts(x, y, 10, 4), self.glow), f' transform="rotate({rot} {x} {y})"'))
            elif k == 'scythe':
                s.add(P('M236,20 L244,22 L210,400 L200,400 Z', '#2b2320', '#05060a', 1.2))
                s.add(P('M240,24 C200,10 140,20 96,60 C150,40 200,40 238,48 Z', s.lin([(0, '#e8eef8'), (1, '#6a7385')]), '#05060a', 1.5))

    def front_props(self):
        s, c = self.s, self.c
        for p in c.get('props', []):
            if p == 'shield':
                sc = c.get('shieldc', self.glow)
                d = 'M40,300 L110,286 L180,300 L174,360 C160,390 130,400 110,410 C90,400 60,390 46,360 Z'
                s.add(P(d, s.lin([(0, shade(sc, .25)), (1, shade(sc, -.45))]), '#05060a', 2.2))
                s.add(P('M52,306 L110,294 L168,306 L163,356 C150,382 128,392 110,400 C92,392 70,382 57,356 Z', 'none', self.trim, 2))
                s.add(emblem(c.get('shieldemblem', 'star'), 110, 340, 18, self.trim, '#05060a'))
            elif p == 'fist':
                gc = c.get('glovec', self.suit2)
                s.add(G(P('M196,330 C192,300 206,286 230,286 C256,286 272,298 272,322 C272,350 256,364 232,366 C210,368 198,354 196,330 Z', s.lin([(0, shade(gc, .2)), (1, shade(gc, -.4))]), '#05060a', 2)
                        + P('M204,306 C220,300 250,300 266,308 M202,322 C220,316 252,316 270,324 M204,338 C222,332 250,334 268,340', stroke='#05060a', sw=1.6, op=.7)
                        + P('M226,286 C224,300 222,312 226,330', stroke='#ffffff', sw=2, op=.2)))
                if c.get('fistglow'):
                    halo(s, 234, 326, 70, c['fistglow'], .6)
            elif p == 'orbhand':
                oc = c.get('orb', self.glow)
                halo(s, 228, 330, 70, oc, .7)
                s.add(C(228, 330, 18, oc) + C(228, 330, 9, '#ffffff', .85))
            elif p == 'flames_low':
                flames(s, 400, [shade(self.glow, -.3), self.glow, mix(self.glow, '#ffffff', .5)], 8, 3, 30, 80, .85)
            elif p == 'reach':
                from hand import reach_hand
                c = self.c
                reach_hand(s, c.get('hx', 196), c.get('hy', 318), c.get('hscale', 1.15), self.skin if self.c.get('head', 'human') in ('human', 'beast') else '#8a92a2',
                           c.get('sleeve', self.suit), c.get('nail'), self.rim, c.get('glovec') if c.get('gloved') else None, self.trim)
            elif p == 'sparks':
                particles(s, self.glow, 26, 60, 400, 2.4, 11)


def cutout(cfg, seed=1):
    """Figure only, transparent background, for poster layouts (title sits behind it)."""
    s = Svg(seed)
    f = Fig(s, cfg)
    f.draw()
    k = cfg.get('zoom', 1.3)
    s.body = [f'<g transform="translate(150 {cfg.get("fy",192)}) scale({k}) translate(-150 -190)">' + ''.join(s.body) + '</g>']
    return s.out()


def character(cfg, seed=1):
    import scenes
    s = Svg(seed)
    scenes.scene(s, cfg.get('scene', 'studio'), {'bg1': cfg.get('bg1', '#1b2233'), 'bg2': cfg.get('bg2', '#06080f'), 'glow': cfg.get('bgglow', cfg.get('glow', '#5ad1ff'))}, seed)
    f = Fig(s, cfg)
    start = len(s.body)
    f.draw()
    k = cfg.get('zoom', 1.3)
    s.body[start:] = [f'<g transform="translate(150 {cfg.get("fy",192)}) scale({k}) translate(-150 -190)">' + ''.join(s.body[start:]) + '</g>']
    # foreground atmosphere: low smoke + grade + vignette + grain
    smoke(s, cfg.get('fog', '#9aa6b8'), 350, 420, 4, .07, seed + 9)
    s.add(R(0, 0, W, H, s.lin([(0, cfg.get('grade', '#000000'), 0), (1, cfg.get('grade', '#000000'), .22)])))
    vignette(s, .55)
    grain(s, .06)
    return s.out()
