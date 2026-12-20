import os
import math
import bpy
import bmesh
from mathutils import Vector

OUT_DIR = r"f:\projetos\jogo\mago"
INPUT_GLB = os.path.join(OUT_DIR, "assets_raw", "mixamo", "tripo_pbr_model_5cbddd74-510e-4564-88b0-513a12573957_meshopt.glb")
HERO_BLEND = os.path.join(OUT_DIR, "blender", "battle_mage_hero.blend")
OUTPUT_FBX = os.path.join(OUT_DIR, "assets_raw", "mixamo", "battle_mage_for_mixamo.fbx")
PREV_FRONT = os.path.join(OUT_DIR, "blender", "hero_preview_front.png")
PREV_BACK = os.path.join(OUT_DIR, "blender", "hero_preview_back.png")
PREV_SIDE = os.path.join(OUT_DIR, "blender", "hero_preview_side.png")

os.makedirs(os.path.dirname(HERO_BLEND), exist_ok=True)


def bbox_world(obj):
    pts = [obj.matrix_world @ Vector(c) for c in obj.bound_box]
    mins = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    maxs = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    return mins, maxs


def render_views(obj):
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_WORKBENCH"
    scene.display.shading.light = "STUDIO"
    scene.display.shading.color_type = "TEXTURE"
    scene.render.resolution_x = 768
    scene.render.resolution_y = 768
    scene.render.film_transparent = False
    scene.world = bpy.data.worlds.new("PrevWorld")
    scene.world.color = (0.14, 0.18, 0.24)

    cam_data = bpy.data.cameras.new("PrevCam")
    cam_data.lens = 42
    cam = bpy.data.objects.new("PrevCam", cam_data)
    bpy.context.collection.objects.link(cam)
    scene.camera = cam

    mins, maxs = bbox_world(obj)
    center = (mins + maxs) * 0.5
    dist = max((maxs - mins)) * 1.9

    views = [
        (PREV_FRONT, Vector((center.x, center.y - dist, center.z + 0.08))),
        (PREV_BACK, Vector((center.x, center.y + dist, center.z + 0.08))),
        (PREV_SIDE, Vector((center.x + dist, center.y, center.z + 0.08))),
    ]
    for path, loc in views:
        cam.location = loc
        direction = center - loc
        cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = path
        bpy.ops.render.render(write_still=True)
        print(f"RENDERED: {path}")


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    print("IMPORTING_GLB...")
    bpy.ops.import_scene.gltf(filepath=INPUT_GLB)

    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    obj = meshes[0]
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)

    bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
    for o in list(bpy.data.objects):
        if o != obj and o.type != "MESH":
            bpy.data.objects.remove(o, do_unlink=True)

    # First rotate +90 on X (exact same frame where we measured the clean Z-gap!)
    obj.rotation_mode = "XYZ"
    obj.rotation_euler = (math.pi * 0.5, 0.0, 0.0)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)

    # Compute Z threshold matching the zero-vertex gap (0.409..0.500 out of 0..1.82)
    mins, maxs = bbox_world(obj)
    z_cut = mins.z + (maxs.z - mins.z) * (0.45 / 1.82)
    print(f"CROPPING_HERO_BELOW_Z: {z_cut:.4f} (range {mins.z:.4f}..{maxs.z:.4f})")

    bm = bmesh.new()
    bm.from_mesh(obj.data)
    to_del = [v for v in bm.verts if v.co.z > z_cut]
    bmesh.ops.delete(bm, geom=to_del, context="VERTS")
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()
    print(f"HERO_RAW: verts={len(obj.data.vertices)}, polys={len(obj.data.polygons)}")

    # Decimate hero ONLY to ~26k crisp triangles (4x sharper than before!)
    target_polys = 26000
    ratio = max(0.005, min(1.0, target_polys / max(1, len(obj.data.polygons))))
    dec = obj.modifiers.new(name="Decimate", type="DECIMATE")
    dec.decimate_type = "COLLAPSE"
    dec.ratio = ratio
    dec.use_collapse_triangulate = True
    print(f"DECIMATING ratio={ratio:.4f}...")
    bpy.ops.object.modifier_apply(modifier=dec.name)
    print(f"HERO_DECIMATED: verts={len(obj.data.vertices)}, polys={len(obj.data.polygons)}")

    # Stand UPRIGHT (+Z up) and face FRONT (-Y):
    # Measured from side preview: Head = -Y, Feet = +Y, Front = +X
    # -> -90 on X sends Head(-Y)->+Z, Feet(+Y)->-Z
    # -> -90 on Z sends Front(+X)->-Y
    obj.rotation_euler = (-math.pi * 0.5, 0.0, 0.0)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
    obj.rotation_euler = (0.0, 0.0, -math.pi * 0.5)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)

    # Scale uniformly to 1.82m tall & place feet flat at Z=0 centered at X=Y=0
    mins, maxs = bbox_world(obj)
    size = maxs - mins
    scale_f = 1.82 / max(0.001, size.z)
    obj.scale = (scale_f, scale_f, scale_f)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)

    mins, maxs = bbox_world(obj)
    cx = (mins.x + maxs.x) * 0.5
    cy = (mins.y + maxs.y) * 0.5
    obj.location = (-cx, -cy, -mins.z)
    bpy.ops.object.transform_apply(location=True, rotation=False, scale=False)

    mins, maxs = bbox_world(obj)
    print(f"FINAL_HERO_BBOX: min={tuple(round(v, 3) for v in mins)} max={tuple(round(v, 3) for v in maxs)}")

    # Crisp texture sizes (2048 for Color, 1024 for Normal/ORM)
    for img in bpy.data.images:
        w, h = img.size[:]
        target = 2048 if "Color" in img.name else 1024
        if max(w, h) > target:
            print(f"SCALING_IMG: {img.name} {w}x{h} -> {target}x{target}")
            img.scale(target, target)
        try:
            img.pack()
        except Exception:
            pass

    obj.name = "BattleMage_Hero"
    obj.data.name = "BattleMage_Hero_Mesh"

    render_views(obj)

    bpy.ops.wm.save_as_mainfile(filepath=HERO_BLEND)
    print(f"BLEND_SAVED: {HERO_BLEND}")

    bpy.ops.export_scene.fbx(
        filepath=OUTPUT_FBX,
        use_selection=True,
        path_mode="COPY",
        embed_textures=True,
        axis_forward="-Z",
        axis_up="Y",
        apply_scale_options="FBX_SCALE_ALL",
        mesh_smooth_type="FACE",
    )
    print(f"FBX_SAVED: {OUTPUT_FBX}")


if __name__ == "__main__":
    main()
