# Joins the two rendered walks side by side and loops them into a video.
# Run: blender -b --factory-startup --python video.py -- <folder with the pictures> <video.mp4>
import bpy, sys, numpy as np
D, DEST = sys.argv[sys.argv.index('--') + 1:][:2]; N, LOOPS = 34, 7
def pixels(p): i = bpy.data.images.load(p); a = np.empty(len(i.pixels), np.float32); i.pixels.foreach_get(a); a = a.reshape(i.size[1], i.size[0], 4); bpy.data.images.remove(i); return a
def save(a, p): i = bpy.data.images.new('o', a.shape[1], a.shape[0]); i.pixels.foreach_set(a.astype(np.float32).ravel()); i.filepath_raw = p; i.file_format = 'PNG'; i.save(); bpy.data.images.remove(i)
few = []
for k in range(N):
    a = np.concatenate([pixels(f'{D}/{n}_glow_{k:02d}.png') for n in ('goata', 'woata')], 1); save(a, f'{D}/pair_{k:02d}.png')
    if k % 6 == 0: few.append(a[::2, ::2])
save(np.concatenate([np.concatenate(few[:3], 1), np.concatenate(few[3:], 1)], 0) if len(few) == 6 else np.concatenate(few, 1), f'{D}/few.png')
s = bpy.context.scene; ed = s.sequence_editor_create(); strips = ed.strips
for l in range(LOOPS):
    st = strips.new_image(f'loop{l}', f'{D}/pair_00.png', 1, 1 + l * N)
    for k in range(1, N): st.elements.append(f'pair_{k:02d}.png')
for n, x, c in (('GOATA', .25, (.44, .87, .6, 1)), ('WOATA', .75, (1, .42, .4, 1))):
    try: t = strips.new_effect(n, 'TEXT', 2 + (x > .5), 1, length=N * LOOPS)
    except TypeError: t = strips.new_effect(n, 'TEXT', 2 + (x > .5), 1, frame_end=1 + N * LOOPS)
    t.text = n; t.font_size = 34; t.color = c; t.location = (x, .955); t.blend_type = 'ALPHA_OVER'
    for k, v in (('alignment_x', 'CENTER'), ('anchor_x', 'CENTER'), ('anchor_y', 'CENTER')):
        if hasattr(t, k): setattr(t, k, v)
s.frame_start, s.frame_end = 1, N * LOOPS; r = s.render; r.fps = 30; r.resolution_x, r.resolution_y = 1280, 1000; r.use_sequencer = True; s.view_settings.view_transform = 'Standard'
if hasattr(r.image_settings, 'media_type'): r.image_settings.media_type = 'VIDEO'
r.image_settings.file_format = 'FFMPEG'; r.ffmpeg.format = 'MPEG4'; r.ffmpeg.codec = 'H264'; r.ffmpeg.constant_rate_factor = 'HIGH'; r.filepath = DEST
bpy.ops.render.render(animation=True); print('>> video done')
