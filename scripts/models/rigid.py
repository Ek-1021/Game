"""Writes still models (guns, the crate, the loot) as .snm: one detail level, no bones."""
import json
import os
import struct
import bpy
import numpy as np


def write(out, names, twice=()):
    """Joins the named objects into one file. Those in `twice` are written again, turned half round, with the same texture."""
    seen, P, N, U, I = {}, [], [], [], []
    for n, s in [(n, 1) for n in names] + [(n, -1) for n in twice]:
        me = bpy.data.objects[n].data
        me.calc_loop_triangles()
        cn = me.corner_normals
        uv = me.uv_layers[0].data
        for t in me.loop_triangles:
            for l, vi in zip(t.loops, t.vertices):
                c, q, u = me.vertices[vi].co, cn[l].vector, uv[l].uv
                k = (n, s, vi, round(q.x, 2), round(q.y, 2), round(q.z, 2), round(u.x, 4), round(u.y, 4))
                if k not in seen:
                    seen[k] = len(P)
                    P.append((s * c.x, c.z, -s * c.y))
                    N.append((s * q.x, q.z, -s * q.y, 0))
                    U.append((u.x, 1 - u.y))
                I.append(seen[k])
    X = np.array(P, np.float32)
    lo, hi = X.min(0), X.max(0)
    blob, L = bytearray(), {'vertices': len(X), 'indices': len(I), 'wide': False}

    def put(name, a):
        while len(blob) % 4:
            blob.append(0)
        L[name] = len(blob)
        blob.extend(a.tobytes())

    q = np.clip(np.round((X - lo) / (hi - lo) * 65535), 0, 65535).astype(np.uint16)
    put('position', np.concatenate([q, np.zeros((len(q), 1), np.uint16)], 1))
    put('normal', np.clip(np.round(np.array(N) * 127), -127, 127).astype(np.int8))
    put('uv', np.round(np.clip(np.array(U), 0, 1) * 65535).astype(np.uint16))
    put('index', np.array(I, np.uint16))
    j = json.dumps({'format': 1, 'parts': [], 'min': [float(round(v, 5)) for v in lo], 'max': [float(round(v, 5)) for v in hi], 'lods': [L]}, separators=(',', ':')).encode()
    j += b' ' * (-len(j) % 4)
    with open(out, 'wb') as f:
        f.write(b'SNM1' + struct.pack('<I', len(j)) + j + bytes(blob))
    print(os.path.basename(out), len(I) // 3, 'tris', len(X), 'verts', (8 + len(j) + len(blob)) // 1024, 'KB', [round(float(v), 3) for v in (*lo, *hi)])
