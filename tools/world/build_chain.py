"""鍊節：把來源模型轉正到 x 軸、置中、減面。原模型沿外框對角線擺放，直接接會變成一段段錯開的碎片。

blender -b -P tools/world/build_chain.py -- <來源 heavy-steel-chain.glb> assets/models/chain.glb
"""
import sys

import bpy
import numpy as np
from mathutils import Matrix, Vector

SRC, OUT = sys.argv[sys.argv.index('--') + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
ob = next(o for o in bpy.data.objects if o.type == 'MESH')
bpy.context.view_layer.objects.active = ob
ob.data.transform(ob.matrix_world)
ob.matrix_world = Matrix()
mod = ob.modifiers.new('d', 'DECIMATE')
mod.ratio = 3000 / len(ob.data.polygons)
bpy.ops.object.modifier_apply(modifier='d')
pts = np.array([v.co[:] for v in ob.data.vertices])
axis = np.linalg.eigh(np.cov(pts.T))[1][:, 2]
ob.data.transform(Vector(axis).rotation_difference(Vector((1, 0, 0))).to_matrix().to_4x4())
pts = np.array([v.co[:] for v in ob.data.vertices])
ob.data.transform(Matrix.Translation(-Vector((pts.min(0) + pts.max(0)) / 2)))
for img in bpy.data.images:
    if max(img.size) > 512:
        img.scale(512, 512)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_image_format='JPEG')
print('DONE', len(ob.data.polygons), pts.max(0) - pts.min(0))
