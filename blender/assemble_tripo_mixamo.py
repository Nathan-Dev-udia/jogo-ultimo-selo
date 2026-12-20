import os
import math
import bpy
import bmesh
from mathutils import Vector, Euler, Matrix

OUT_DIR = r"f:\projetos\jogo\mago"
BASE_FBX = os.path.join(OUT_DIR, "assets_raw", "mixamo_mov", "Standard Walk.fbx")
RUN_FBX = os.path.join(OUT_DIR, "assets_raw", "mixamo_mov", "Running.fbx")
SLASH_FBX = os.path.join(OUT_DIR, "assets_raw", "mixamo", "Great Sword Slash.fbx")
BLOCK_FBX = os.path.join(OUT_DIR, "assets_raw", "mixamo_mov", "Sword And Shield Block sem skin.fbx")
CAST_FBX = os.path.join(OUT_DIR, "assets_raw", "mixamo_mov", "Fishing Cast.fbx")

OUT_BLEND = os.path.join(OUT_DIR, "blender", "battle_mage_mixamo_final.blend")
OUT_GLB = os.path.join(OUT_DIR, "public", "models", "battle_mage.glb")

os.makedirs(os.path.dirname(OUT_BLEND), exist_ok=True)
os.makedirs(os.path.dirname(OUT_GLB), exist_ok=True)


def get_action_fcurves(action):
    """Compatible with both Blender 4.x and Blender 5.x slotted actions."""
    if hasattr(action, "fcurves") and len(action.fcurves) > 0:
        return list(action.fcurves)
    fcs = []
    if hasattr(action, "layers"):
        for layer in action.layers:
            for strip in layer.strips:
                if hasattr(strip, "channelbags"):
                    for bag in strip.channelbags:
                        fcs.extend(list(bag.fcurves))
    return fcs


def strip_horizontal_root_motion(action, bone_name="mixamorig:Hips", loc_scale=1.0):
    """Keep vertical bounce (local Y) on Mixamo Hips while pinning X/Z in place and removing bad non-Hips locations/scales."""
    fcs = get_action_fcurves(action)
    hips_loc_path = f'pose.bones["{bone_name}"].location'
    for fc in fcs:
        # Never allow imported Mixamo scale tracks to squash/stretch the mesh
        if fc.data_path.endswith(".scale"):
            for kp in fc.keyframe_points:
                kp.co[1] = 1.0
                kp.handle_left[1] = 1.0
                kp.handle_right[1] = 1.0
            fc.update()
            continue

        # Remove / zero location drift on non-Hips bones (prevents arm/spine tearing!)
        if fc.data_path.endswith(".location") and fc.data_path != hips_loc_path:
            for kp in fc.keyframe_points:
                kp.co[1] = 0.0
                kp.handle_left[1] = 0.0
                kp.handle_right[1] = 0.0
            fc.update()
            continue

        if fc.data_path == hips_loc_path:
            if not fc.keyframe_points:
                continue
            if fc.array_index in (0, 2):
                # Pin horizontal X and Z completely in place
                for kp in fc.keyframe_points:
                    kp.co[1] = 0.0
                    kp.handle_left[1] = 0.0
                    kp.handle_right[1] = 0.0
            else:
                # Preserve vertical bounce Y scaled to armature units (e.g. 0.01 for cm-space Maria FBX!)
                for kp in fc.keyframe_points:
                    val = kp.co[1] * loc_scale
                    val = max(-0.28, min(0.18, val))
                    kp.co[1] = val
                    kp.handle_left[1] = kp.handle_left[1] * loc_scale
                    kp.handle_right[1] = kp.handle_right[1] * loc_scale
            fc.update()


def make_material(name, base_color, roughness=0.2, metallic=0.1, emission=None, emission_strength=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.diffuse_color = base_color
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = base_color
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if emission is not None and emission_strength > 0:
        bsdf.inputs["Emission Color"].default_value = emission
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def clean_non_tpose_weights(mesh_obj):
    """Remove accidental arm/hand vertex weights from torso, coat flaps, and potions."""
    arm_groups = {
        "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand",
        "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand",
    }
    arm_indices = {vg.index for vg in mesh_obj.vertex_groups if vg.name in arm_groups}
    if not arm_indices:
        return

    mw = mesh_obj.matrix_world
    cleaned = 0
    for v in mesh_obj.data.vertices:
        wp = mw @ v.co
        # Torso, belt, pouch, potions, and coat skirt live inside |x| < 0.21, z < 1.24
        if abs(wp.x) < 0.215 and wp.z < 1.24:
            to_remove = [g.group for g in v.groups if g.group in arm_indices and g.weight > 0.001]
            if to_remove:
                for gi in to_remove:
                    mesh_obj.vertex_groups[gi].remove([v.index])
                # Re-normalize remaining weights
                rem = [(g.group, g.weight) for g in v.groups]
                s = sum(w for _, w in rem)
                if s > 0.0001:
                    for gi, w in rem:
                        mesh_obj.vertex_groups[gi].add([v.index], w / s, "REPLACE")
                cleaned += 1
    print(f"CLEANED_WEIGHT_VERTS: {cleaned}")


def attach_arcane_blade(arm_obj):
    """Build glowing Lâmina Arcana and bind it 100% to mixamorig:RightHand in REST pose."""
    prev_pose = arm_obj.data.pose_position
    arm_obj.data.pose_position = "REST"
    bpy.context.view_layer.update()

    rh = arm_obj.data.bones.get("mixamorig:RightHand")
    if rh is None:
        print("WARN: mixamorig:RightHand not found!")
        arm_obj.data.pose_position = prev_pose
        return

    hand_world = arm_obj.matrix_world @ rh.head_local
    # Place hilt slightly forward/down inside the palm (facing -Y forward in Blender world)
    grip_pos = hand_world + Vector((0.0, -0.02, -0.04))
    sword_rot = Euler((math.pi * 0.42, 0.0, 0.0), "XYZ").to_matrix().to_4x4()
    sw_m = Matrix.Translation(grip_pos) @ sword_rot
    inv_arm = arm_obj.matrix_world.inverted()

    mat_gold = make_material("Mat_Gold", (0.95, 0.76, 0.29, 1.0), roughness=0.25, metallic=0.82)
    mat_leather = make_material("Mat_Leather", (0.42, 0.25, 0.13, 1.0), roughness=0.82, metallic=0.0)
    mat_blade = make_material(
        "Mat_ArcaneBlade",
        (0.08, 0.72, 1.0, 1.0),
        roughness=0.14,
        metallic=0.15,
        emission=(0.06, 0.68, 1.0, 1.0),
        emission_strength=1.8,
    )
    mat_core = make_material(
        "Mat_ArcaneBladeCore",
        (0.62, 0.96, 1.0, 1.0),
        roughness=0.1,
        metallic=0.05,
        emission=(0.45, 0.95, 1.0, 1.0),
        emission_strength=2.6,
    )

    def add_sw_part(name, bm, mat):
        # Convert world-space sword geometry into armature local space
        bmesh.ops.transform(bm, matrix=inv_arm @ sw_m, verts=bm.verts)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        mesh = bpy.data.meshes.new(name)
        bm.to_mesh(mesh)
        bm.free()
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.collection.objects.link(obj)
        obj.data.materials.append(mat)
        obj.parent = arm_obj
        vg = obj.vertex_groups.new(name="mixamorig:RightHand")
        vg.add([v.index for v in mesh.vertices], 1.0, "REPLACE")
        mod = obj.modifiers.new(name="Armature", type="ARMATURE")
        mod.object = arm_obj

    def bm_box(sx, sy, sz, loc=(0, 0, 0), rot=(0, 0, 0)):
        bm = bmesh.new()
        m = Matrix.Translation(loc) @ Euler(rot, "XYZ").to_matrix().to_4x4() @ Matrix.Diagonal((sx, sy, sz, 1.0))
        bmesh.ops.create_cube(bm, size=1.0, matrix=m)
        return bm

    def bm_cyl(r1, r2, h, loc=(0, 0, 0)):
        bm = bmesh.new()
        bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=8, radius1=r2, radius2=r1, depth=h, matrix=Matrix.Translation(loc))
        return bm

    def bm_sph(r, loc=(0, 0, 0), scale=(1, 1, 1)):
        bm = bmesh.new()
        m = Matrix.Translation(loc) @ Matrix.Diagonal((scale[0], scale[1], scale[2], 1.0))
        bmesh.ops.create_uvsphere(bm, u_segments=8, v_segments=5, radius=r, matrix=m)
        return bm

    add_sw_part("Sword_Grip", bm_cyl(0.022, 0.022, 0.23, (0, 0, -0.05)), mat_leather)
    add_sw_part("Sword_Pommel", bm_sph(0.042, (0, 0, -0.175)), mat_gold)
    add_sw_part("Sword_Guard", bm_box(0.29, 0.056, 0.054, (0, 0, 0.072)), mat_gold)
    add_sw_part("Sword_WingL", bm_box(0.085, 0.046, 0.080, (0.16, 0, 0.102), (0, -0.58, 0)), mat_gold)
    add_sw_part("Sword_WingR", bm_box(0.085, 0.046, 0.080, (-0.16, 0, 0.102), (0, 0.58, 0)), mat_gold)
    add_sw_part("Sword_Gem", bm_sph(0.036, (0, 0, 0.072), (1.0, 1.35, 1.0)), mat_core)

    bm_blade = bmesh.new()
    secs = [(0.10, 0.082, 0.026), (0.38, 0.088, 0.028), (0.82, 0.064, 0.020), (1.12, 0.002, 0.002)]
    rings = []
    for z, w, t in secs:
        rings.append([
            bm_blade.verts.new((-w, 0, z)),
            bm_blade.verts.new((0, -t, z)),
            bm_blade.verts.new((w, 0, z)),
            bm_blade.verts.new((0, t, z)),
        ])
    for i in range(len(rings) - 1):
        for s in range(4):
            sn = (s + 1) % 4
            bm_blade.faces.new((rings[i][s], rings[i][sn], rings[i + 1][sn], rings[i + 1][s]))
    bm_blade.faces.new(list(reversed(rings[0])))
    add_sw_part("Sword_Blade", bm_blade, mat_blade)
    add_sw_part("Sword_BladeCore", bm_box(0.038, 0.046, 0.74, (0, 0, 0.48)), mat_core)

    arm_obj.data.pose_position = prev_pose
    bpy.context.view_layer.update()
    print(f"SWORD_ATTACHED_AT: {tuple(round(v, 3) for v in grip_pos)}")


def import_anim_only(fbx_path, new_name, keep_in_place=False, loc_scale=1.0):
    before_objs = set(bpy.data.objects)
    before_acts = set(bpy.data.actions)
    bpy.ops.import_scene.fbx(filepath=fbx_path)
    new_objs = [o for o in bpy.data.objects if o not in before_objs]
    new_acts = [a for a in bpy.data.actions if a not in before_acts]

    chosen = None
    if new_acts:
        chosen = new_acts[0]
        chosen.name = new_name
        chosen.use_fake_user = True
        if keep_in_place:
            strip_horizontal_root_motion(chosen, loc_scale=loc_scale)
        print(f"IMPORTED_ANIM: {new_name} frames={tuple(round(x, 1) for x in chosen.frame_range[:])} loc_scale={loc_scale}")

    for o in new_objs:
        bpy.data.objects.remove(o, do_unlink=True)
    return chosen


def key_mixamo_action(arm_obj, name, keyframes):
    """Create clean fallback actions respecting Mixamo bone rotation_mode (QUATERNION or XYZ)."""
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="POSE")
    if not arm_obj.animation_data:
        arm_obj.animation_data_create()
    act = bpy.data.actions.new(name=name)
    act.use_fake_user = True
    arm_obj.animation_data.action = act

    for frame, rot_map, hip_offset in keyframes:
        for pb in arm_obj.pose.bones:
            pb.rotation_quaternion = (1.0, 0.0, 0.0, 0.0)
            pb.rotation_euler = (0.0, 0.0, 0.0)
            if pb.name == "mixamorig:Hips":
                pb.location = hip_offset if hip_offset else (0.0, 0.0, 0.0)
        if rot_map:
            for bname, eul in rot_map.items():
                pb = arm_obj.pose.bones.get(bname)
                if not pb:
                    continue
                if pb.rotation_mode == "QUATERNION":
                    pb.rotation_quaternion = Euler(eul, "XYZ").to_quaternion()
                else:
                    pb.rotation_euler = eul
        for pb in arm_obj.pose.bones:
            if pb.rotation_mode == "QUATERNION":
                pb.keyframe_insert(data_path="rotation_quaternion", frame=frame)
            else:
                pb.keyframe_insert(data_path="rotation_euler", frame=frame)
            if pb.name == "mixamorig:Hips":
                pb.keyframe_insert(data_path="location", frame=frame)

    bpy.ops.object.mode_set(mode="OBJECT")
    return act


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=BASE_FBX)

    arm_obj = [o for o in bpy.data.objects if o.type == "ARMATURE"][0]
    mesh_obj = [o for o in bpy.data.objects if o.type == "MESH"][0]
    print(f"BASE_LOADED: arm={arm_obj.name}, mesh={mesh_obj.name}, verts={len(mesh_obj.data.vertices)}")

    # Rename base walk action
    walk_act = arm_obj.animation_data.action if arm_obj.animation_data else None
    if walk_act:
        walk_act.name = "Walk"
        walk_act.use_fake_user = True
        strip_horizontal_root_motion(walk_act)

    # Clean non-T-pose accidental arm weights bleeding into torso/coat/potions
    clean_non_tpose_weights(mesh_obj)

    # Attach glowing Lâmina Arcana strictly to mixamorig:RightHand
    attach_arcane_blade(arm_obj)

    # Import Mixamo animations
    actions = {}
    if walk_act:
        actions["Walk"] = walk_act
    if os.path.exists(RUN_FBX):
        a = import_anim_only(RUN_FBX, "Run", keep_in_place=True)
        if a:
            actions["Run"] = a
    if os.path.exists(SLASH_FBX):
        # Great Sword Slash.fbx was exported with Maria in centimeters (100x Hips location!)
        a = import_anim_only(SLASH_FBX, "Slash1", keep_in_place=True, loc_scale=0.01)
        if a:
            actions["Slash1"] = a
    if os.path.exists(BLOCK_FBX):
        a = import_anim_only(BLOCK_FBX, "CastDart", keep_in_place=True)
        if a:
            actions["CastDart"] = a
    if os.path.exists(CAST_FBX):
        a = import_anim_only(CAST_FBX, "CastRune", keep_in_place=True)
        if a:
            actions["CastRune"] = a

    # Fallback clean actions for Idle, Jump, Dodge, Death until downloaded from Mixamo
    actions["Idle"] = key_mixamo_action(arm_obj, "Idle", [
        (1,  {"mixamorig:Spine": (0.02, 0, 0), "mixamorig:LeftArm": (0.04, 0, 0.08), "mixamorig:RightArm": (-0.04, 0, -0.08)}, (0, 0, 0)),
        (24, {"mixamorig:Spine": (0.05, 0, 0), "mixamorig:Spine1": (-0.03, 0, 0), "mixamorig:Head": (-0.02, 0, 0), "mixamorig:LeftArm": (0.06, 0, 0.11), "mixamorig:RightArm": (-0.02, 0, -0.10)}, (0, -0.015, 0)),
        (48, {"mixamorig:Spine": (0.02, 0, 0), "mixamorig:LeftArm": (0.04, 0, 0.08), "mixamorig:RightArm": (-0.04, 0, -0.08)}, (0, 0, 0)),
    ])
    actions["Jump"] = key_mixamo_action(arm_obj, "Jump", [
        (1,  {"mixamorig:LeftUpLeg": (-0.35, 0, 0), "mixamorig:LeftLeg": (0.65, 0, 0), "mixamorig:RightUpLeg": (0.18, 0, 0), "mixamorig:RightLeg": (0.35, 0, 0),
              "mixamorig:LeftArm": (-0.35, 0, 0.25), "mixamorig:RightArm": (-0.25, 0, -0.25)}, (0, 0.05, 0)),
        (18, {"mixamorig:LeftUpLeg": (-0.20, 0, 0), "mixamorig:LeftLeg": (0.45, 0, 0), "mixamorig:RightUpLeg": (0.10, 0, 0), "mixamorig:RightLeg": (0.25, 0, 0),
              "mixamorig:LeftArm": (-0.20, 0, 0.35), "mixamorig:RightArm": (-0.15, 0, -0.35)}, (0, 0.03, 0)),
    ])
    actions["Dodge"] = key_mixamo_action(arm_obj, "Dodge", [
        (1,  {"mixamorig:Hips": (0.25, 0, 0), "mixamorig:LeftUpLeg": (-0.7, 0, 0), "mixamorig:LeftLeg": (1.1, 0, 0), "mixamorig:RightUpLeg": (-0.7, 0, 0), "mixamorig:RightLeg": (1.1, 0, 0)}, (0, -0.1, 0)),
        (8,  {"mixamorig:Hips": (math.pi * 1.0, 0, 0), "mixamorig:LeftUpLeg": (-1.0, 0, 0), "mixamorig:LeftLeg": (1.3, 0, 0), "mixamorig:RightUpLeg": (-1.0, 0, 0), "mixamorig:RightLeg": (1.3, 0, 0)}, (0, -0.35, 0)),
        (16, {"mixamorig:Hips": (math.pi * 1.98, 0, 0), "mixamorig:LeftUpLeg": (-0.15, 0, 0), "mixamorig:RightUpLeg": (0.15, 0, 0)}, (0, 0, 0)),
    ])
    actions["Death"] = key_mixamo_action(arm_obj, "Death", [
        (1,  {}, (0, 0, 0)),
        (10, {"mixamorig:Hips": (0.18, 0, 0), "mixamorig:LeftUpLeg": (-0.55, 0, 0), "mixamorig:LeftLeg": (1.2, 0, 0), "mixamorig:RightUpLeg": (-0.55, 0, 0), "mixamorig:RightLeg": (1.2, 0, 0)}, (0, -0.35, 0)),
        (22, {"mixamorig:Hips": (-math.pi * 0.46, 0, 0), "mixamorig:LeftArm": (0, 0, 0.75), "mixamorig:RightArm": (0, 0, -0.75)}, (0, -0.76, 0)),
    ])

    # Clear old NLA tracks and push all actions cleanly
    if not arm_obj.animation_data:
        arm_obj.animation_data_create()
    for t in list(arm_obj.animation_data.nla_tracks):
        arm_obj.animation_data.nla_tracks.remove(t)
    for name, act in actions.items():
        track = arm_obj.animation_data.nla_tracks.new()
        track.name = name
        s, e = act.frame_range[:]
        strip = track.strips.new(name, int(max(1, s)), act)
        strip.action_frame_start = s
        strip.action_frame_end = e

    arm_obj.animation_data.action = actions["Idle"]

    # Ensure textures are packed
    for img in bpy.data.images:
        try:
            img.pack()
        except Exception:
            pass

    bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND)
    print(f"BLEND_SAVED: {OUT_BLEND}")

    bpy.ops.export_scene.gltf(
        filepath=OUT_GLB,
        export_format="GLB",
        export_yup=True,
        export_apply=False,
        export_animations=True,
        export_animation_mode="ACTIONS",
        export_nla_strips=False,
    )
    print(f"GLB_SAVED: {OUT_GLB} | ACTIONS={list(actions.keys())}")


if __name__ == "__main__":
    main()
