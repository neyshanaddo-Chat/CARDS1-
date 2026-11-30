# Small seeded generator that behaves the same in Python and in the browser (Park-Miller).
class Random:
    def __init__(self, seed=1):
        self.s = (int(abs(seed)) % 2147483646) + 1
    def random(self):
        self.s = (self.s * 16807) % 2147483647
        return (self.s - 1) / 2147483646
    def uniform(self, a, b):
        return a + (b - a) * self.random()
    def randint(self, a, b):
        return a + int(self.random() * (b - a + 1))
    def choice(self, seq):
        return seq[int(self.random() * len(seq))]
_g = Random(42)
def random():
    return _g.random()
def uniform(a, b):
    return _g.uniform(a, b)
def randint(a, b):
    return _g.randint(a, b)
def choice(seq):
    return _g.choice(seq)
