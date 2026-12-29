# Builds the goataLABS man in Blender: body, skeleton, hologram look and walk.
# Run: blender -b --factory-startup --python man.py -- <output folder> [check | goata | woata | file | web]
# Body and shapes: MakeHuman, CC0 (blender/mh). He walks along +Y, so a camera at -Y sees him from behind.
import bpy, bmesh, sys, os, math, time
import numpy as np
from mathutils import Vector, Matrix
from bpy_extras.object_utils import world_to_camera_view
T0 = time.time(); HERE = os.path.dirname(os.path.abspath(__file__)); OUT = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else HERE
S = bpy.context.scene; TAU = math.tau; rad = math.radians
MH = ('\\\\?\\' if os.name == 'nt' else '') + os.path.join(HERE, 'mh', '')  # the prefix lets Windows open long paths
say = lambda *a: print('>>', f'{time.time() - T0:.1f}s', *a, flush=True)
mix = lambda a, b, k: a + (b - a) * k
def ss(a, b, x): x = np.clip((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x)

# --- Body ------------------------------------------------------------------------
V, G, g = [], {}, ''
for l in open(MH + 'base.obj'):
    t = l.split()
    if not t: continue
    if t[0] == 'v': V.append([float(x) for x in t[1:4]])
    elif t[0] == 'g': g = t[1]
    elif t[0] == 'f': G.setdefault(g, []).append([int(q.split('/')[0]) - 1 for q in t[1:]])
V = np.array(V)
for f, w in [('caucasian-male-young', .7), ('african-male-young', .3), ('universal-male-young-maxmuscle-averageweight', .58), ('male-young-maxmuscle-averageweight-idealproportions', .25)]:
    for l in open(MH + f + '.target'):
        t = l.split()
        if len(t) == 4 and t[0] != '#': V[int(t[0])] += w * np.array([float(x) for x in t[1:]])
NB = 13380; lo, hi = V[:NB, 1].min(), V[:NB, 1].max(); V = np.stack([-V[:, 0], V[:, 2], V[:, 1] - lo], 1) * (1.78 / (hi - lo))
J = {k[6:]: Vector(V[sorted({i for f in fs for i in f})].mean(0)) for k, fs in G.items() if k.startswith('joint-')}

def obj(name, verts, faces):
    m = bpy.data.meshes.new(name); m.from_pydata([tuple(v) for v in verts], [], faces); m.update()
    o = bpy.data.objects.new(name, m); S.collection.objects.link(o); return o
def compact(faces):
    ids = sorted({i for f in faces for i in f}); at = {v: k for k, v in enumerate(ids)}; return V[ids], [[at[i] for i in f] for f in faces]
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
body = obj('Body', *compact(G['body'])); b = bmesh.new(); b.from_mesh(body.data)
for _ in range(40):
    for v, c in [(v, sum((e.other_vert(v).co for e in v.link_edges), Vector()) / len(v.link_edges)) for v in b.verts if .77 < v.co.z < 1.03 and abs(v.co.x) < .1]:
        v.co = v.co.lerp(c, float(.5 * (1 - ss(.045, .1, abs(v.co.x))) * ss(.77, .84, v.co.z) * (1 - ss(.97, 1.03, v.co.z))))
b.to_mesh(body.data); b.free()  # the hips are smoothed like a mannequin's
eyes = obj('Eyes', *compact(G['helper-l-eye'] + G['helper-r-eye']))

# --- Skeleton --------------------------------------------------------------------
BONES = [('pelvis', 'pelvis', 'spine-4', None), ('spine', 'spine-4', 'spine-2', 'pelvis'), ('chest', 'spine-2', 'neck', 'spine'), ('neck', 'neck', 'head', 'chest'), ('head', 'head', 'head-2', 'neck')]
for s, n in (('l', 'L'), ('r', 'R')):
    BONES += [('clav' + n, s + '-clavicle', s + '-shoulder', 'chest'), ('upper' + n, s + '-shoulder', s + '-elbow', 'clav' + n), ('fore' + n, s + '-elbow', s + '-hand', 'upper' + n), ('hand' + n, s + '-hand', s + '-finger-3-1', 'fore' + n),
              ('thigh' + n, s + '-upper-leg', s + '-knee', 'pelvis'), ('shin' + n, s + '-knee', s + '-ankle', 'thigh' + n), ('foot' + n, s + '-ankle', s + '-toe-3-1', 'shin' + n), ('toe' + n, s + '-toe-3-1', s + '-toe-3-4', 'foot' + n)]
    for i in '12345': BONES += [(f'f{i}{k}{n}', f'{s}-finger-{i}-{k}', f'{s}-finger-{i}-{k + 1}', f'f{i}{k - 1}{n}' if k > 1 else 'hand' + n) for k in (1, 2, 3)]
rig = bpy.data.objects.new('Rig', bpy.data.armatures.new('Rig')); S.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig; bpy.ops.object.mode_set(mode='EDIT')
for n, a, b, p in BONES:
    e = rig.data.edit_bones.new(n); e.head, e.tail = J[a], J[b]
    if p: e.parent = rig.data.edit_bones[p]
bpy.ops.object.mode_set(mode='OBJECT')
bpy.ops.object.select_all(action='DESELECT'); body.select_set(True); rig.select_set(True); bpy.context.view_layer.objects.active = rig
bpy.ops.object.parent_set(type='ARMATURE_AUTO'); say('weights', len(body.vertex_groups), 'loose verts', sum(not v.groups for v in body.data.vertices))
def bind(o, weights):
    o.parent = rig; o.modifiers.new('Rig', 'ARMATURE').object = rig
    for n, w in weights.items():
        vg = o.vertex_groups.new(name=n)
        for i, x in enumerate(w):
            if x > 0: vg.add([i], float(x), 'REPLACE')
bind(eyes, {'head': np.ones(len(eyes.data.vertices))})

# Rings of light follow this value: height on the trunk and legs, distance along the arms, and heel to toe along the feet.
def rings(o, W=None):
    P = np.array([v.co for v in o.data.vertices]); r = P[:, 2].copy()
    for s, n in (('l', 'L'), ('r', 'R')):
        if W is None: break
        a, b, c, d = (np.array(J[s + k]) for k in ('-shoulder', '-elbow', '-hand', '-finger-3-4')); best = np.full(len(P), 9.); at = np.zeros(len(P)); run = 0
        for p, q in ((a, b), (b, c), (c, d)):
            u = q - p; L = np.linalg.norm(u); t = np.clip((P - p) @ u / L / L, 0 if run else -.5, 1.3 if q is d else 1); e = np.linalg.norm(P - p - t[:, None] * u, axis=1); m = e < best; best[m] = e[m]; at[m] = run + t[m] * L; run += L
        w = ss(.05, .95, sum(W.get(k + n, 0) for k in ('upper', 'fore', 'hand')) + sum(W.get(f'f{i}{k}{n}', 0) for i in '12345' for k in (1, 2, 3))); r = mix(r, a[2] + .02 - at, w)
    ank = J['l-ankle']; w = ss(-.005, .075, P[:, 1] - ank.y) * (1 - ss(.075, .135, P[:, 2])) * (abs(P[:, 0]) < .4); r = mix(r, ank.z - (P[:, 1] - ank.y), w)
    for n, x in (('ring', r), ('foot', (1 - ss(.05, .16, P[:, 2])) * (abs(P[:, 0]) < .4))): o.data.attributes.new(n, 'FLOAT', 'POINT').data.foreach_set('value', x.astype(np.float32))
def weights(o):
    W = {g.name: np.zeros(len(o.data.vertices)) for g in o.vertex_groups}; names = [g.name for g in o.vertex_groups]
    for v in o.data.vertices:
        for g in v.groups: W[names[g.group]][v.index] = g.weight
    return W
rings(body, weights(body)); rings(eyes)

# --- Hologram look -----------------------------------------------------------------
def look(name, fill, lines, rim, every=.0105, far=False):
    m = bpy.data.materials.new(name); m.surface_render_method = 'DITHERED'; t = m.node_tree; t.nodes.clear(); L = t.links.new
    def nd(k, **kw):
        n = t.nodes.new('ShaderNode' + k)
        for a, b in kw.items(): setattr(n, a, b)
        return n
    def op(o, *a, clamp=False):
        n = nd('Math', operation=o, use_clamp=clamp)
        for i, x in enumerate(a): L(x, n.inputs[i]) if hasattr(x, 'links') else setattr(n.inputs[i], 'default_value', x)
        return n.outputs[0]
    face = nd('LayerWeight'); face.inputs['Blend'].default_value = .5; edge = face.outputs['Facing']; geo = nd('NewGeometry'); nor = geo.outputs['Normal']
    def lamp(v, p):
        d = nd('VectorMath', operation='DOT_PRODUCT'); L(nor, d.inputs[0]); d.inputs[1].default_value = Vector(v).normalized(); return op('POWER', op('MAXIMUM', d.outputs['Value'], 0.), p)
    light = op('ADD', op('ADD', op('MULTIPLY', lamp((-.8, -.45, .5), 1.8), .62), op('MULTIPLY', lamp((.95, -.1, .15), 2.2), .42)), op('MULTIPLY', lamp((0, -.5, .9), 3.), .25))
    a = nd('Attribute', attribute_name='ring').outputs['Fac']; saw = op('ABSOLUTE', op('SUBTRACT', op('FRACT', op('DIVIDE', a, every)), .5)); line = op('SUBTRACT', 1., op('DIVIDE', saw, .13), clamp=True)
    bright = op('ADD', op('MULTIPLY', light, fill), op('MULTIPLY', op('POWER', edge, 3.4), rim))
    total = op('ADD', op('ADD', bright, .003), op('MULTIPLY', line, op('ADD', op('MULTIPLY', light, lines), op('ADD', op('MULTIPLY', edge, lines * .3), lines * .06))))
    em = nd('Emission'); em.inputs['Color'].default_value = (.93, .97, 1, 1); L(op('MULTIPLY', op('MULTIPLY', line, lines) if far else total, op('ADD', 1., op('MULTIPLY', nd('Attribute', attribute_name='foot').outputs['Fac'], .2))), em.inputs['Strength']); out = nd('OutputMaterial').inputs['Surface']
    if far: mx = nd('MixShader'); L(geo.outputs['Backfacing'], mx.inputs[0]); L(nd('BsdfTransparent').outputs[0], mx.inputs[1]); L(em.outputs[0], mx.inputs[2]); L(mx.outputs[0], out)
    else: L(em.outputs[0], out)
    return m
LOOKS = {'Skin': (.06, .5, 1.4)}; WEAR = [(body, 'Skin'), (eyes, 'Skin')]
def floor_look():
    m = bpy.data.materials.new('Floor'); t = m.node_tree; t.nodes.clear(); at = t.nodes.new('ShaderNodeSeparateXYZ'); t.links.new(t.nodes.new('ShaderNodeNewGeometry').outputs['Position'], at.inputs[0]); v = .13
    for axis, stops in ((0, ((-.75, 0), (-.2, 1), (.2, 1), (.75, 0))), (1, ((-.95, 0), (-.1, 1), (.7, .8), (2.8, 0)))):
        c = t.nodes.new('ShaderNodeFloatCurve'); r = t.nodes.new('ShaderNodeMapRange'); r.inputs[1].default_value, r.inputs[2].default_value = stops[0][0], stops[-1][0]; t.links.new(at.outputs[axis], r.inputs[0]); t.links.new(r.outputs[0], c.inputs['Value']); pts = c.mapping.curves[0].points
        for (x, y), i in zip(stops, range(4)): X = (x - stops[0][0]) / (stops[-1][0] - stops[0][0]); q = pts[0] if i == 0 else pts[len(pts) - 1] if i == 3 else pts.new(X, y); q.location = (X, y); q.handle_type = 'VECTOR'
        c.mapping.update(); k = t.nodes.new('ShaderNodeMath'); k.operation = 'MULTIPLY'; t.links.new(c.outputs[0], k.inputs[0])
        if isinstance(v, float): k.inputs[1].default_value = v
        else: t.links.new(v, k.inputs[1])
        v = k.outputs[0]
    e = t.nodes.new('ShaderNodeEmission'); t.links.new(v, e.inputs['Strength']); t.links.new(e.outputs[0], t.nodes.new('ShaderNodeOutputMaterial').inputs['Surface']); return m
STRIDE = .84 / .62
near, far = ({k: look(k + tag, *v, far=f) for k, v in LOOKS.items()} for tag, f in (('', False), (' far', True)))
def side(looks):
    lines.hide_render = looks is far
    for o, k in WEAR: o.data.materials.clear(); o.data.materials.append(looks[k])
lines = obj('Floor', [(x, k * STRIDE / 4 + d, .0005) for k in range(-5, 12) for x, d in ((-.75, -.003), (.75, -.003), (.75, .003), (-.75, .003))], [[i * 4 + j for j in range(4)] for i in range(17)]); lines.data.materials.append(floor_look())
side(near)
for o, _ in WEAR:
    o.data.polygons.foreach_set('use_smooth', [True] * len(o.data.polygons))
    q = o.modifiers.new('Smooth', 'SUBSURF'); q.levels = q.render_levels = 2

# --- Walk --------------------------------------------------------------------------
# One full cycle is phase 0 to 1, starting as the heel lands. Angles in degrees, distances in metres.
WALKS = {'woata': dict(yaw=22, whip=20, bow=-.042, tilt=9, gap=.07, over=-4), 'goata': dict(yaw=-1.5, whip=-14, bow=.018, tilt=2.2, gap=.088, over=3.4)}
STANCE, TRAVEL = .62, .84
SWING = dict(reach=.385, a=.7, b=1., fwd=.17, lift=.004)  # how the foot travels through the air, fitted so the knee bends like a real one
def curve(*pts):
    # A smooth loop through the points that never stops or overshoots between them.
    x = np.array([a for a, _ in pts], float); y = np.array([b for _, b in pts], float); h = np.diff(x); d = np.diff(y) / h; n = len(d); m = np.zeros(n + 1)
    for i in range(n):
        a, b, ha, hb = d[i - 1], d[i], h[i - 1], h[i]
        if a * b > 0: m[i] = 3 * (ha + hb) / ((2 * hb + ha) / a + (hb + 2 * ha) / b)
    m[n] = m[0]
    def at(p):
        i = min(int(np.searchsorted(x, p, 'right')) - 1, n - 1); t = (p - x[i]) / h[i]; t2, t3 = t * t, t * t * t
        return float((2 * t3 - 3 * t2 + 1) * y[i] + (t3 - 2 * t2 + t) * h[i] * m[i] + (3 * t2 - 2 * t3) * y[i + 1] + (t3 - t2) * h[i] * m[i + 1])
    return at
PITCH = curve((0, -20), (.075, 0), (.28, 0), (.42, 11), (.52, 32), (.61, 57), (.67, 64), (.75, 42), (.85, 5), (.94, -17), (1, -20))  # heel up is positive
WHIP = curve((0, 0), (.45, 0), (.67, 1), (.9, 0), (1, 0))
KNEE = curve((0, 7), (.14, 19), (.38, 7), (.5, 15), (.62, 40), (.73, 62), (.88, 25), (.97, 5), (1, 7))
LOAD = curve((0, 0), (.13, 1), (.47, 1), (.62, 0), (1, 0))
rot = lambda axis, d: Matrix.Rotation(rad(d), 3, axis); wave = lambda p, at: math.cos(TAU * (p - at))
def frame(d, ref): y = d.normalized(); x = (ref - y * ref.dot(y)).normalized(); return Matrix((x, y, x.cross(y))).transposed()
turned = lambda d0, r0, d1, r1: frame(d1, r1) @ frame(d0, r0).transposed()
ANK, TOE, TIP = J['l-ankle'], J['l-toe-3-1'], J['l-toe-3-4']; HEEL = min(v.co.y for v in body.data.vertices if v.co.z < .03 and v.co.x < 0 and abs(v.co.x) < .4) + .012; BEND = 42
A_, C_ = (J['l-knee'] - J['l-upper-leg']).length, (J['l-ankle'] - J['l-knee']).length

def foot(p, side, w):
    # Heel-to-toe pitch, then the turn-out, then the heel flick. Positive yaw turns the toes away from the middle.
    return rot('Y', -side * w['whip'] * WHIP(p)) @ rot('Z', -side * w['yaw']) @ rot('X', -PITCH(p))
def planted(p, side, w):
    # Where the toe joint is while the foot is down: rolling on the heel, then flat, then over the toes.
    up = PITCH(p % 1); z = rot('Z', -side * w['yaw']); at = Vector((side * w['gap'], SWING['reach'] - TRAVEL * p / STANCE, 0))
    if up < 0: heel = at + z @ Vector((0, HEEL - TOE.y, 0)); return heel + z @ rot('X', -up) @ Vector((0, TOE.y - HEEL, TOE.z))
    tip = Vector((0, TIP.y - TOE.y, 0)); return at + z @ (tip + rot('X', -max(0, up - BEND)) @ (Vector((0, 0, TOE.z)) - tip)) + Vector((0, 0, .029 * math.sin(rad(min(up, 45)))))
def toe_joint(p, side, w):
    if p <= STANCE: return planted(p, side, w)
    # In the air the foot leaves and lands at the speed of the ground, so it never jerks.
    e = .004; k = (p - STANCE) / (1 - STANCE); n = 1 - STANCE; a, b = planted(STANCE, side, w), planted(0, side, w); va = (a - planted(STANCE - e, side, w)) / e * n; vb = (planted(e, side, w) - b) / e * n; k2, k3 = k * k, k * k * k
    va *= SWING['a']; vb *= SWING['b']; va.z = min(va.z, .12); at = a * (2 * k3 - 3 * k2 + 1) + va * (k3 - 2 * k2 + k) + b * (3 * k2 - 2 * k3) + vb * (k3 - k2); at.y += SWING['fwd'] * 16 * k2 * (1 - k) ** 2; at.z += SWING['lift'] * math.sin(math.pi * k) ** 2; return at
SOFT = curve((0, 0), (.5, 0), (.6, 1), (.94, 1), (1, 0)); NEAR = [(d, math.exp(-.5 * (d / .02) ** 2)) for d in np.linspace(-.05, .05, 11)]; ALL = sum(k for _, k in NEAR)
def eased(p, side, w):
    # Rounds off the moment the toes leave the ground. A planted foot is left exactly where it is.
    at = toe_joint(p, side, w); k = SOFT(p)
    return at if k <= 0 else at.lerp(sum((toe_joint((p + d) % 1, side, w) * (g / ALL) for d, g in NEAR), Vector()), k)
def ankle(p, side, w): return eased(p, side, w) + foot(p, side, w) @ Vector((0, ANK.y - TOE.y, ANK.z - TOE.z))
SWAY = .021
def hips(p, w, z): return rot('Z', 4.5 * wave(p, .5)) @ rot('Y', w['tilt'] * wave(p, .25)) @ rot('X', -3), Vector((-SWAY * wave(p, .3), .008 * math.cos(2 * TAU * (p - .1)), z))
def heights(w):
    # The standing leg sets how high the hips ride, so the knees bend the way real knees do.
    N = 60; got = []
    for i in range(N):
        p = i / N; R, at = hips(p, w, 0); top = 0; tot = 0
        for side, q in ((-1, p), (1, (p + .5) % 1)):
            c = LOAD(q) + 1e-4; h = at + R @ (J['l-upper-leg' if side < 0 else 'r-upper-leg'] - J['pelvis']); a = ankle(q, side, w); k = math.pi - rad(KNEE(q)); L2 = A_ ** 2 + C_ ** 2 - 2 * A_ * C_ * math.cos(k); top += c * (a.z - h.z + math.sqrt(max(.1, L2 - (a.x - h.x) ** 2 - (a.y - h.y) ** 2))); tot += c
        got.append(top / tot)
    f = np.fft.rfft(got); keep_ = np.zeros_like(f); keep_[[0, 2, 4]] = f[[0, 2, 4]]; return lambda p: float((keep_[0].real + 2 * sum((keep_[k] * np.exp(1j * TAU * k * p)).real for k in (2, 4))) / N)
for w in WALKS.values(): w['z'] = heights(w)
STEP = TRAVEL / STANCE; GAP = STEP / 4  # ground covered in one cycle; the floor lines repeat four times in it
def roll(phase, o=None): (o or lines).location.y = -(phase % .25) * STEP

def soft_min(a, b, s=.003): h = max(s - abs(a - b), 0) / s; return min(a, b) - h * h * s / 4
HAND = dict(turn=10, lift=-12, thumb=10)
def pose(w, phase, rig=rig):
    p = phase % 1; M, H, R = {}, {}, {}; B = rig.data.bones; fwd = Vector((0, 1, 0)); info = {}
    def put(n, r, at=None):
        par = B[n].parent; H[n] = at if at is not None else H[par.name] + R[par.name] @ (B[n].head_local - B[par.name].head_local); R[n] = r
    tilt, twist = w['tilt'] * wave(p, .25), wave(p, .5); put('pelvis', *hips(p, w, w['z'](p)))
    put('spine', rot('Z', 1.5 * twist) @ rot('Y', tilt * .35 - w['over'] * wave(p, .3)) @ rot('X', -3.5)); put('chest', rot('Z', -6 * wave(p, .52)) @ rot('Y', -tilt * .25 - w['over'] * wave(p, .3)) @ rot('X', -2.5 - .6 * math.cos(2 * TAU * (p - .1))))
    put('neck', rot('Z', -2.5 * wave(p, .53)) @ rot('X', -1.5)); put('head', rot('Z', -.8 * wave(p, .55)) @ rot('X', .5 * math.cos(2 * TAU * (p - .15))))
    for n, side in (('L', -1), ('R', 1)):
        s = n.lower(); q = (p + (.5 if side > 0 else 0)) % 1; F = foot(q, side, w); put('thigh' + n, Matrix.Identity(3)); hip = H['thigh' + n]; ank = ankle(q, side, w)
        d = ank - hip; reach = A_ + C_ - .0012; L = soft_min(d.length, reach); u = d.normalized(); a = (A_ ** 2 - C_ ** 2 + L * L) / (2 * L); h = math.sqrt(max(0, A_ ** 2 - a * a)); face = rot('Z', -side * w['yaw'] * .55) @ fwd; f = (face - u * face.dot(u)).normalized()
        knee = hip + u * a + f * h + Vector((side * w['bow'] * LOAD(q), 0, 0)); info[n] = (round(math.degrees(math.pi - math.acos(max(-1, min(1, (A_ ** 2 + C_ ** 2 - L * L) / (2 * A_ * C_))))), 1), round((d.length - L) * 1000, 1))
        put('thigh' + n, turned(J[s + '-knee'] - J[s + '-upper-leg'], fwd, knee - hip, face)); put('shin' + n, turned(J[s + '-ankle'] - J[s + '-knee'], fwd, ank - knee, rot('Z', -side * w['yaw'] * .8) @ fwd), knee); put('foot' + n, F, ank)
        put('toe' + n, F @ rot('X', min(max(0, PITCH(q)), BEND) * (1 if q <= STANCE else 1 - ss(STANCE, .76, q)) + 6 * WHIP(q)))
        # Arms hang from the shoulder: the forearm trails the upper arm a little, and the hand trails the forearm.
        sw = rad(-5 + 16 * wave(q, .52)); bend = sw + rad(15 + 9 * wave(q, .57)); front = .5 + .5 * wave(q, .55); put('clav' + n, R['chest'] @ rot('Z', side * 3 * wave(q, .5)) @ rot('Y', side * 2))
        up1, fo1 = Vector((side * .06, .27 * math.sin(sw), -.27 * math.cos(sw))), Vector((side * mix(.036, -.012, front), .25 * math.sin(bend), -.25 * math.cos(bend))); up0, fo0 = J[s + '-elbow'] - J[s + '-shoulder'], J[s + '-hand'] - J[s + '-elbow']
        h0, h1 = up0.cross(fo0), Vector((1, 0, 0)); put('upper' + n, turned(up0, h0, up1, h1)); r = turned(fo0, h0, fo1, h1)
        put('fore' + n, Matrix.Rotation(side * rad(15), 3, fo1) @ r); r = rot('X', HAND['lift'] + 6 * wave(q, .66)) @ Matrix.Rotation(side * rad(HAND['turn']), 3, fo1) @ r; put('hand' + n, r)
        for i in '12345':
            j = [J[f'{s}-finger-{i}-{k}'] for k in (1, 2, 3, 4)]; ax = (j[1] - j[0]).cross(j[3] - j[2]).normalized(); c = r
            for k in (1, 2, 3): c = c @ Matrix.Rotation(rad((HAND['thumb'], 8, 8)[k - 1] if i == '1' else (12, 18, 12)[k - 1] + 3 * int(i)), 3, ax); put(f'f{i}{k}{n}', c)
    for n, *_ in BONES:
        b = B[n]; M[n] = Matrix.Translation(H[n]) @ (R[n] @ b.matrix_local.to_3x3()).to_4x4(); k = dict(parent_matrix=M[b.parent.name], parent_matrix_local=b.parent.matrix_local) if b.parent else {}
        rig.pose.bones[n].matrix_basis = b.convert_local_to_pose(M[n], b.matrix_local, invert=True, **k)
    bpy.context.view_layer.update(); return H, info

# --- Camera and pictures -------------------------------------------------------------
cam = bpy.data.objects.new('Camera', bpy.data.cameras.new('Camera')); S.collection.objects.link(cam); S.camera = cam
def view(turn, dist=6.2, high=1.25, aim=.89, lens=108): a = rad(turn); cam.location = (-math.sin(a) * dist, -math.cos(a) * dist, high); cam.rotation_euler = (Vector((0, 0, aim)) - cam.location).to_track_quat('-Z', 'Y').to_euler(); cam.data.lens = lens; cam.data.sensor_fit = 'VERTICAL'; cam.data.sensor_height = 36
S.render.engine = 'BLENDER_EEVEE'; S.eevee.taa_render_samples = 48; S.render.film_transparent = True; S.render.image_settings.file_format = 'PNG'; S.render.image_settings.color_mode = 'RGBA'
try: S.view_settings.view_transform = 'Standard'
except TypeError as x: say('view transform', x)
def shot(path, size):
    S.render.resolution_x, S.render.resolution_y = size
    for looks, q in ((near, path), (far, path.replace('.png', '_far.png'))): side(looks); S.render.filepath = q; bpy.ops.render.render(write_still=True)
    side(near); say('picture', os.path.basename(path))
def pixels(path): i = bpy.data.images.load(path); a = np.empty(len(i.pixels), np.float32); i.pixels.foreach_get(a); a = a.reshape(i.size[1], i.size[0], 4); bpy.data.images.remove(i); return a
def blur(a, r):
    for ax in (0, 1):
        n = a.shape[ax]; k = np.exp(-.5 * (np.minimum(np.arange(n), n - np.arange(n)) / r) ** 2); k /= k.sum(); sh = [1, 1, 1]; sh[ax] = -1; a = np.fft.ifft(np.fft.fft(a, axis=ax) * np.fft.fft(k).reshape(sh), axis=ax).real
    return a
def save(a, path):
    i = bpy.data.images.new('out', a.shape[1], a.shape[0], alpha=True); i.pixels.foreach_set(np.clip(a, 0, 1).astype(np.float32).ravel()); i.filepath_raw = path; i.file_format = 'PNG'; i.save(); bpy.data.images.remove(i)
def lit(f): a, b = pixels(f), pixels(f.replace('.png', '_far.png')); return a[..., :3] * a[..., 3:] + .3 * b[..., :3] * b[..., 3:] * a[..., 3:]
def glow(c): hot = np.clip(c - .36, 0, 1); return c + .55 * blur(hot, 3) + .75 * blur(hot, 16) + .5 * blur(hot, 50)
def sheet(rows, path, shine=True): c = np.concatenate([np.concatenate([lit(f) for f in r], 1) for r in rows[::-1]], 0); c = (glow(c) if shine else c) + .02; save(np.dstack([c, np.ones(c.shape[:2])]), path)
def floor(): e = body.evaluated_get(bpy.context.evaluated_depsgraph_get()); a = np.empty(len(e.data.vertices) * 3, np.float32); e.data.vertices.foreach_get('co', a); return float(a[2::3].min())

FRAMES = 34  # one walking cycle at 30 pictures a second
def keyed(rig, w, floor_=None):
    # Stores the walk in the file, so it plays in Blender with the space bar.
    last = {}
    for f in range(FRAMES + 1):
        pose(w, f / FRAMES, rig)
        for b in rig.pose.bones:
            q = b.rotation_quaternion; b.rotation_mode = 'QUATERNION'
            if b.name in last and q.dot(last[b.name]) < 0: b.rotation_quaternion = -q
            last[b.name] = b.rotation_quaternion.copy(); b.keyframe_insert('rotation_quaternion', frame=f + 1); b.keyframe_insert('location', frame=f + 1)
def blend(path):
    twin = rig.copy(); twin.data = rig.data; twin.name = 'WOATA'; S.collection.objects.link(twin); rig.name = 'GOATA'
    for o, _ in WEAR:
        c = o.copy(); S.collection.objects.link(c); c.parent = twin; c.matrix_parent_inverse = o.matrix_parent_inverse.copy()
        for m in c.modifiers:
            if m.type == 'ARMATURE': m.object = twin
    keyed(rig, WALKS['goata']); keyed(twin, WALKS['woata']); rig.location.x, twin.location.x = -.55, .55
    for f in range(FRAMES + 1): lines.location.y = -f / FRAMES * STEP; lines.keyframe_insert('location', frame=f + 1)
    for o in S.objects:
        for m in o.modifiers:
            if m.type == 'SUBSURF': m.levels = 1
    lines.scale.x = 1.6; S.frame_start, S.frame_end = 1, FRAMES; S.render.fps = 30; S.frame_set(1); S.render.film_transparent = False; view(0)
    w = S.world or bpy.data.worlds.new('Black'); S.world = w; w.color = (0, 0, 0)
    for n in w.node_tree.nodes:
        if n.type == 'BACKGROUND': n.inputs[0].default_value = (0, 0, 0, 1); n.inputs[1].default_value = 0
    for a in (a for scr in bpy.data.screens for a in scr.areas if a.type == 'VIEW_3D'):
        v = a.spaces.active; v.shading.type = 'RENDERED'; v.shading.use_scene_world_render = True; v.overlay.show_overlays = False; r = v.region_3d; r.view_perspective = 'PERSP'; r.view_rotation = cam.rotation_euler.to_quaternion(); r.view_location = (0, 0, .9); r.view_distance = 5
    bpy.ops.wm.save_as_mainfile(filepath=path, compress=True)

def web(path, N=48):
    # Packs the body and both walks into one small file for the page (js/man.js reads it). Axes become x right, y up, z forward.
    import gzip, json
    swap = lambda a: a[:, [0, 2, 1]]; pos, ring, jo, we, quads = [], [], [], [], []; names = [b[0] for b in BONES]; base = 0
    for o in (body, eyes):
        for m in o.modifiers:
            if m.type == 'ARMATURE': m.show_viewport = False
            else: m.levels = 1
        bpy.context.view_layer.update(); e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()); me = e.to_mesh(); n = len(me.vertices); a = np.empty(n * 3, np.float32); me.vertices.foreach_get('co', a); pos.append(swap(a.reshape(n, 3)))
        a = np.empty(n, np.float32); me.attributes['ring'].data.foreach_get('value', a); ring.append(a); gid = {g.index: names.index(g.name) for g in o.vertex_groups if g.name in names}
        for v in me.vertices:
            g = sorted(((g.weight, gid[g.group]) for g in v.groups if g.group in gid), reverse=True)[:4]; t = sum(x for x, _ in g) or 1; q = [round(x / t * 255) for x, _ in g] + [0] * (4 - len(g)); q[0] += 255 - sum(q); we.append(q); jo.append([b for _, b in g] + [0] * (4 - len(g)))
        f = np.empty(len(me.polygons) * 4, np.int32); assert all(p.loop_total == 4 for p in me.polygons); me.loops.foreach_get('vertex_index', f); quads.append(f.reshape(-1, 4) + base); base += n; e.to_mesh_clear()
        for m in o.modifiers: m.show_viewport = True
    pos, ring, jo, we, quads = np.concatenate(pos), np.concatenate(ring), np.array(jo), np.array(we), np.concatenate(quads); n = len(pos); assert n < 65536, n
    # Neighbours are stored next to each other, as small steps from one to the next, which packs far better.
    lo, hi = pos.min(0), pos.max(0); q = np.round((pos - lo) / (hi - lo) * 65535).astype(np.int64); code = np.zeros(n, np.int64)
    for b in range(10):
        for k in range(3): code |= ((q[:, k] >> (6 + b)) & 1) << (3 * b + k)
    order = np.argsort(code); back = np.empty(n, np.int64); back[order] = np.arange(n); q, ring, jo, we = q[order], ring[order], jo[order], we[order]; quads = back[quads]; quads = np.array([np.roll(f, -int(f.argmin())) for f in quads]); quads = quads[np.lexsort((quads[:, 1], quads[:, 0]))]
    r0, r1 = float(ring.min()), float(ring.max()); rq = np.round((ring - r0) / (r1 - r0) * 65535).astype(np.int64); out = []
    def steps(a): d = np.diff(a, prepend=0).astype(np.int64); d = ((d + 32768) % 65536) - 32768; z = ((d << 1) ^ (d >> 63)) & 65535; out.extend(((z & 255).astype(np.uint8).tobytes(), (z >> 8).astype(np.uint8).tobytes()))
    for k in range(3): steps(q[:, k])
    steps(rq); f = quads.copy(); f[:, 1:] -= f[:, :1]; steps(f[:, 0])
    for k in (1, 2, 3): steps(f[:, k])
    out += [jo.astype(np.uint8).T.tobytes(), we.astype(np.uint8).T.tobytes()]; P = Matrix(((1, 0, 0, 0), (0, 0, 1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
    for w in ('goata', 'woata'):
        got = []
        for i in range(N): pose(WALKS[w], i / N); got.append([[(1e4 if c == 3 else 32000) * m[r_][c] for r_ in range(3) for c in range(4)] for m in (P @ rig.pose.bones[b].matrix @ rig.data.bones[b].matrix_local.inverted() @ P for b in names)])
        steps(np.round(np.array(got)).astype(np.int64).reshape(N, -1).T.ravel())
    at = lambda v: [round(v.x, 5), round(v.z, 5), round(v.y, 5)]; pts = {}
    for k, l in (('L', 'l'), ('R', 'r')): a, t = J[l + '-ankle'], J[l + '-toe-3-4']; pts |= {'hip' + k: ['thigh' + k, at(J[l + '-upper-leg'])], 'knee' + k: ['shin' + k, at(J[l + '-knee'])], 'ankle' + k: ['foot' + k, at(a)], 'heel' + k: ['foot' + k, at(Vector((a.x, HEEL, .055)))], 'toe' + k: ['toe' + k, at(Vector((t.x, t.y, .03)))], 'heelSole' + k: ['foot' + k, at(Vector((a.x, HEEL + .01, 0)))], 'toeSole' + k: ['toe' + k, at(Vector((t.x, t.y, 0)))]}
    pts |= {'chest': ['chest', at((J['l-shoulder'] + J['r-shoulder']) / 2)], 'head': ['head', at(J['head-2'])], 'pelvis': ['pelvis', at(J['pelvis'])]}
    head = json.dumps(dict(verts=n, quads=len(quads), bones=names, frames=N, lo=lo.tolist(), hi=hi.tolist(), ring=[r0, r1], points=pts, step=STEP, leg=A_ + C_, shin=C_), separators=(',', ':')).encode(); head += b' ' * (-len(head) % 4)
    data = gzip.compress(len(head).to_bytes(4, 'little') + head + b''.join(out), 9, mtime=0); open(path, 'wb').write(data); say('web file', n, 'points', len(quads), 'faces', round(len(data) / 1024), 'KB')

if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True); job = (sys.argv[sys.argv.index('--') + 2:] or ['check'])[0]
    if job == 'check':
        S.eevee.taa_render_samples = 12
        for n, w in WALKS.items():
            for i in range(20): H, k = pose(w, i / 20); say(n, i / 20, 'hips', round(H['pelvis'].z, 3), 'left knee', *k['L'], 'right', *k['R'], 'lowest', round(floor() * 1000, 1), 'mm')
            rows = []
            for t in (90, 0):
                row = []
                for i in range(8): pose(w, i / 8); view(t, lens=104); row.append(f'{OUT}/c{t}_{i}.png'); shot(row[-1], (230, 400))
                rows.append(row)
            sheet(rows, f'{OUT}/check_{n}.png', False)
    elif job == 'web': web(f'{OUT}/man.bin')
    elif job == 'file': blend(f'{OUT}/man.blend'); say('saved')
    else:
        S.eevee.taa_render_samples = 32; w = WALKS[job]
        for i in range(FRAMES): pose(w, i / FRAMES); roll(i / FRAMES); view(0, lens=104); f = f'{OUT}/{job}_{i:02d}.png'; shot(f, (640, 1000)); sheet([[f]], f'{OUT}/{job}_glow_{i:02d}.png')
