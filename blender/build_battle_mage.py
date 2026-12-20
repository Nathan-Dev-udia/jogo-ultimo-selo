import os
import math
import bpy
import bmesh
from mathutils import Vector, Euler, Matrix

OUT_DIR = r"f:\projetos\jogo\mago"
BLEND_PATH = os.path.join(OUT_DIR, "blender", "battle_mage.blend")
GLB_PATH = os.path.join(OUT_DIR, "public", "models", "battle_mage.glb")

os.makedirs(os.path.dirname(BLEND_PATH), exist_ok=True)
os.makedirs(os.path.dirname(GLB_PATH), exist_ok=True)


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------
def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def hex_to_rgba(h, a=1.0):
    h = h.lstrip("#")
    return (
        int(h[0:2], 16) / 255.0,
        int(h[2:4], 16) / 255.0,
        int(h[4:6], 16) / 255.0,
        a,
    )


def lerp_rgba(c1, c2, t):
    t = max(0.0, min(1.0, t))
    return tuple(c1[i] + (c2[i] - c1[i]) * t for i in range(4))


def make_pixel_image(name, width, height, painter_fn):
    img = bpy.data.images.new(name=name, width=width, height=height, alpha=True)
    buf = [0.0] * (width * height * 4)
    for y in range(height):
        v = y / max(1, height - 1)
        for x in range(width):
            u = x / max(1, width - 1)
            r, g, b, a = painter_fn(x, y, u, v)
            idx = (y * width + x) * 4
            buf[idx] = r
            buf[idx + 1] = g
            buf[idx + 2] = b
            buf[idx + 3] = a
    img.pixels.foreach_set(buf)
    img.pack()
    return img


def make_material(
    name,
    base_color=(0.8, 0.8, 0.8, 1.0),
    image=None,
    roughness=0.78,
    metallic=0.0,
    emission=None,
    emission_strength=0.0,
    double_sided=False,
):
    mat = bpy.data.materials.new(name=name)
    mat.diffuse_color = base_color
    mat.use_backface_culling = not double_sided
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (420, 0)
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (100, 0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    if image is not None:
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.location = (-260, 120)
        tex.image = image
        tex.interpolation = "Closest"
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
        if emission is not None and emission_strength > 0:
            nt.links.new(tex.outputs["Color"], bsdf.inputs["Emission Color"])
            bsdf.inputs["Emission Strength"].default_value = emission_strength
    else:
        bsdf.inputs["Base Color"].default_value = base_color
        if emission is not None and emission_strength > 0:
            bsdf.inputs["Emission Color"].default_value = emission
            bsdf.inputs["Emission Strength"].default_value = emission_strength

    return mat


# ---------------------------------------------------------------------------
# Crisp Pixel-Art Textures (Matched to ref/Designer (1).png)
# ---------------------------------------------------------------------------
def build_textures():
    c_teal = hex_to_rgba("#18ccc6")
    c_teal_light = hex_to_rgba("#59f7ea")
    c_blue = hex_to_rgba("#1b52bd")
    c_purple = hex_to_rgba("#6d34c9")
    c_purple_light = hex_to_rgba("#a86ef7")
    c_navy = hex_to_rgba("#142754")
    c_gold = hex_to_rgba("#f2c24b")
    c_cyan = hex_to_rgba("#40f2e0")
    c_green = hex_to_rgba("#38c460")
    c_green_dark = hex_to_rgba("#1d7d43")

    # 1. Cape: asymmetric turquoise -> cobalt -> purple + checker border + cyan spiral wave
    def paint_cape(x, y, u, v):
        diag = (1.0 - v) * 0.66 + (1.0 - u) * 0.42
        if diag < 0.36:
            col = lerp_rgba(c_teal, c_blue, diag / 0.36)
        elif diag < 0.70:
            col = lerp_rgba(c_blue, c_purple, (diag - 0.36) / 0.34)
        else:
            col = lerp_rgba(c_purple, c_navy, min(1.0, (diag - 0.70) / 0.45))

        checker = ((x // 3) + (y // 3)) % 2 == 0
        if v < 0.22:
            if checker and (y % 6 < 4):
                col = c_teal_light if u > 0.48 else c_purple_light
            elif v < 0.05:
                col = c_purple if u < 0.5 else c_teal
        elif v < 0.32 and checker and ((x + y * 2) % 5 == 0):
            col = lerp_rgba(col, c_teal_light, 0.55)

        if u < 0.14 and checker and v < 0.80:
            col = lerp_rgba(c_purple_light, col, 0.35)
        if u > 0.82 and v > 0.52:
            col = lerp_rgba(c_teal, c_teal_light, 0.42 if checker else 0.10)

        sx = (u - 0.5) * 2.2
        sy = (v - 0.41) * 2.2
        dist = math.hypot(sx, sy)
        ang = math.atan2(sy, sx)
        if 0.11 < dist < 0.70:
            spiral = math.sin(dist * 17.0 - ang * 2.0)
            if spiral > 0.54:
                col = c_teal_light
            elif spiral > 0.32:
                col = lerp_rgba(col, c_teal, 0.75)
        if dist < 0.11:
            col = c_teal_light
        return col

    # 2. Chest surcoat: deep royal navy with purple/cyan patterned center vest
    def paint_chest(x, y, u, v):
        checker = ((x // 3) + (y // 3)) % 2 == 0
        col = hex_to_rgba("#1c3f8a")
        dist_front = min(u, 1.0 - u)
        if dist_front < 0.14:
            col = c_purple if checker else hex_to_rgba("#402578")
            if (y // 4) % 3 == 0 and checker:
                col = lerp_rgba(col, c_cyan, 0.55)
        elif dist_front < 0.17:
            col = c_gold
        elif v > 0.84:
            col = c_teal if u < 0.5 else hex_to_rgba("#11234d")
        elif v < 0.10:
            col = hex_to_rgba("#11234d")
        return col

    # 3. Flap plaid (Teal/Green)
    def paint_flap_teal(x, y, u, v):
        checker = ((x // 4) + (y // 4)) % 2 == 0
        col = c_teal if checker else c_green
        if ((x // 4) % 3 == 0) and ((y // 4) % 2 == 0):
            col = c_green_dark
        if v < 0.10 or u < 0.08 or u > 0.92:
            col = c_navy
        if 0.04 < v < 0.11:
            col = c_gold
        return col

    # 4. Flap plaid (Purple/Blue)
    def paint_flap_purple(x, y, u, v):
        checker = ((x // 4) + (y // 4)) % 2 == 0
        col = c_purple if checker else c_blue
        if ((x // 4) % 3 == 0) and ((y // 4) % 2 == 0):
            col = c_navy
        if v < 0.10 or u < 0.08 or u > 0.92:
            col = c_navy
        if 0.04 < v < 0.11:
            col = c_gold
        return col

    return (
        make_pixel_image("tex_cape_pixel", 64, 64, paint_cape),
        make_pixel_image("tex_chest_pixel", 64, 64, paint_chest),
        make_pixel_image("tex_flap_teal", 32, 32, paint_flap_teal),
        make_pixel_image("tex_flap_purple", 32, 32, paint_flap_purple),
    )


# ---------------------------------------------------------------------------
# Lofting & Mesh Utilities
# ---------------------------------------------------------------------------
def build_loft_mesh(name, rings, material, arm_obj, bone_weights_fn, uv_mode="cyl", smooth=False, cap_bottom=True, cap_top=True):
    bm = bmesh.new()
    ring_verts = []
    ring_vs = []

    for r in rings:
        center, rx, ry, rot, v_coord, n_seg = r
        c = Vector(center)
        rm = Euler(rot, "XYZ").to_matrix() if rot else Matrix.Identity(3)
        verts = []
        for s in range(n_seg):
            ang = (s / n_seg) * math.pi * 2.0 - math.pi * 0.5
            local = Vector((math.cos(ang) * rx, math.sin(ang) * ry, 0.0))
            verts.append(bm.verts.new(c + rm @ local))
        ring_verts.append(verts)
        ring_vs.append(v_coord)

    uv_layer = bm.loops.layers.uv.new("UVMap")
    n_seg = len(ring_verts[0])

    for i in range(len(ring_verts) - 1):
        r0 = ring_verts[i]
        r1 = ring_verts[i + 1]
        v0 = ring_vs[i]
        v1 = ring_vs[i + 1]
        for s in range(n_seg):
            sn = (s + 1) % n_seg
            f = bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))
            u0 = s / n_seg
            u1 = (s + 1) / n_seg
            if uv_mode == "cyl":
                for loop, uv in zip(f.loops, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]):
                    loop[uv_layer].uv = uv
            else:
                for loop in f.loops:
                    loop[uv_layer].uv = (0.5, 0.5)

    if cap_bottom:
        f_bot = bm.faces.new(list(reversed(ring_verts[0])))
        for loop in f_bot.loops:
            loop[uv_layer].uv = (0.5, ring_vs[0])
    if cap_top:
        f_top = bm.faces.new(ring_verts[-1])
        for loop in f_top.loops:
            loop[uv_layer].uv = (0.5, ring_vs[-1])

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()

    for p in mesh.polygons:
        p.use_smooth = smooth

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(material)
    obj.parent = arm_obj

    groups = {}
    for v in mesh.vertices:
        weights = bone_weights_fn(v.co)
        total = sum(weights.values())
        if total <= 0:
            continue
        for bname, w in weights.items():
            if w <= 0.001:
                continue
            if bname not in groups:
                groups[bname] = obj.vertex_groups.new(name=bname)
            groups[bname].add([v.index], w / total, "REPLACE")

    mod = obj.modifiers.new(name="Armature", type="ARMATURE")
    mod.object = arm_obj
    return obj


def build_flap_mesh(name, top_pts, bot_pts, material, arm_obj, bone_weights_fn):
    bm = bmesh.new()
    n = len(top_pts)
    mid_pts = [Vector(top_pts[i]).lerp(Vector(bot_pts[i]), 0.5) for i in range(n)]
    for i in range(n):
        mid_pts[i].x *= 1.03
        mid_pts[i].y *= 1.04

    v_rows = [
        [bm.verts.new(p) for p in top_pts],
        [bm.verts.new(p) for p in mid_pts],
        [bm.verts.new(p) for p in bot_pts],
    ]
    uv_layer = bm.loops.layers.uv.new("UVMap")
    for r in range(2):
        for c in range(n - 1):
            f = bm.faces.new((v_rows[r][c], v_rows[r + 1][c], v_rows[r + 1][c + 1], v_rows[r][c + 1]))
            f.smooth = False
            v0 = 1.0 - r * 0.5
            v1 = 1.0 - (r + 1) * 0.5
            u0 = c / (n - 1)
            u1 = (c + 1) / (n - 1)
            for loop, uv in zip(f.loops, [(u0, v0), (u0, v1), (u1, v1), (u1, v0)]):
                loop[uv_layer].uv = uv

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(material)
    obj.parent = arm_obj

    groups = {}
    for v in mesh.vertices:
        weights = bone_weights_fn(v.co)
        total = sum(weights.values())
        for bname, w in weights.items():
            if w <= 0.001:
                continue
            if bname not in groups:
                groups[bname] = obj.vertex_groups.new(name=bname)
            groups[bname].add([v.index], w / total, "REPLACE")

    mod = obj.modifiers.new(name="Armature", type="ARMATURE")
    mod.object = arm_obj
    return obj


def create_rigid_part(name, bm, material, bone_name, arm_obj, smooth=False):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()

    if not mesh.uv_layers:
        uv_layer = mesh.uv_layers.new(name="UVMap")
        for poly in mesh.polygons:
            for li in poly.loop_indices:
                co = mesh.vertices[mesh.loops[li].vertex_index].co
                uv_layer.data[li].uv = (co.x * 1.5 + 0.5, co.z * 1.5 + 0.5)

    for p in mesh.polygons:
        p.use_smooth = smooth

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(material)
    obj.parent = arm_obj

    vg = obj.vertex_groups.new(name=bone_name)
    vg.add([v.index for v in mesh.vertices], 1.0, "REPLACE")

    mod = obj.modifiers.new(name="Armature", type="ARMATURE")
    mod.object = arm_obj
    return obj


def bm_box(sx, sy, sz, loc=(0, 0, 0), rot=(0, 0, 0)):
    bm = bmesh.new()
    m = Matrix.Translation(loc) @ Euler(rot, "XYZ").to_matrix().to_4x4() @ Matrix.Diagonal((sx, sy, sz, 1.0))
    bmesh.ops.create_cube(bm, size=1.0, matrix=m)
    return bm


def bm_cyl(r_top, r_bot, height, segs=8, loc=(0, 0, 0), rot=(0, 0, 0)):
    bm = bmesh.new()
    m = Matrix.Translation(loc) @ Euler(rot, "XYZ").to_matrix().to_4x4()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r_bot, radius2=r_top, depth=height, matrix=m)
    return bm


def bm_sphere(radius, segs=10, rings=7, loc=(0, 0, 0), scale=(1, 1, 1)):
    bm = bmesh.new()
    m = Matrix.Translation(loc) @ Matrix.Diagonal((scale[0], scale[1], scale[2], 1.0))
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=radius, matrix=m)
    return bm


# ---------------------------------------------------------------------------
# Strictly Vertical Aligned Armature (+Z up, -Y forward, +X left, -X right)
# align_roll((0, -1, 0)) guarantees:
#   +rx = pure forward swing (-Y) on downward bones / lean forward on upward bones
#   -rx = pure backward swing (+Y) -> Shin knee bend strictly backward!
#   +ry = axial twist around the bone length (turn torso left/right!)
#   -rz/+rz = pure sideways abduction (Arm_L out = -rz, Arm_R out = +rz)
# ---------------------------------------------------------------------------
def build_armature():
    arm_data = bpy.data.armatures.new("BattleMageArmature")
    arm_obj = bpy.data.objects.new("BattleMageRig", arm_data)
    bpy.context.collection.objects.link(arm_obj)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="EDIT")

    eb = arm_data.edit_bones
    roll_ref = Vector((0.0, -1.0, 0.0))

    def add_bone(name, head, tail, parent=None, connected=False):
        b = eb.new(name)
        b.head = Vector(head)
        b.tail = Vector(tail)
        b.align_roll(roll_ref)
        if parent is not None:
            b.parent = eb[parent]
            b.use_connect = connected
        return b

    add_bone("Root", (0, 0, 0.0), (0, 0, 0.20))
    add_bone("Hips", (0, 0, 0.96), (0, 0, 1.10), "Root")
    add_bone("Spine", (0, 0, 1.10), (0, 0, 1.30), "Hips", True)
    add_bone("Chest", (0, 0, 1.30), (0, 0, 1.54), "Spine", True)
    add_bone("Head", (0, 0, 1.54), (0, 0, 1.84), "Chest", True)

    # Strictly vertical left arm (+X) — free casting hand
    add_bone("Arm_L", (0.245, 0, 1.46), (0.245, 0, 1.19), "Chest")
    add_bone("Forearm_L", (0.245, 0, 1.19), (0.245, 0, 0.93), "Arm_L", True)
    add_bone("Hand_L", (0.245, 0, 0.93), (0.245, 0, 0.82), "Forearm_L", True)

    # Strictly vertical right arm (-X) — Lâmina Arcana
    add_bone("Arm_R", (-0.245, 0, 1.46), (-0.245, 0, 1.19), "Chest")
    add_bone("Forearm_R", (-0.245, 0, 1.19), (-0.245, 0, 0.93), "Arm_R", True)
    add_bone("Hand_R", (-0.245, 0, 0.93), (-0.245, 0, 0.82), "Forearm_R", True)

    # Strictly vertical legs
    add_bone("Leg_L", (0.115, 0, 0.94), (0.115, 0, 0.50), "Hips")
    add_bone("Shin_L", (0.115, 0, 0.50), (0.115, 0, 0.10), "Leg_L", True)
    add_bone("Leg_R", (-0.115, 0, 0.94), (-0.115, 0, 0.50), "Hips")
    add_bone("Shin_R", (-0.115, 0, 0.50), (-0.115, 0, 0.10), "Leg_R", True)

    # Flowing cape chain behind back (+Y)
    add_bone("Cape1", (0, 0.15, 1.50), (0, 0.21, 1.14), "Chest")
    add_bone("Cape2", (0, 0.21, 1.14), (0, 0.27, 0.74), "Cape1", True)
    add_bone("Cape3", (0, 0.27, 0.74), (0, 0.33, 0.36), "Cape2", True)

    bpy.ops.object.mode_set(mode="OBJECT")
    return arm_obj


# ---------------------------------------------------------------------------
# Chiseled Stylized Low-Poly Head (NOT a smooth ball!)
# ---------------------------------------------------------------------------
def build_chiseled_head(arm_obj, mats):
    mat_skin = mats["skin"]
    mat_vit = mats["vitiligo"]
    mat_hair = mats["hair"]
    mat_gold = mats["gold"]
    mat_sclera = mats["sclera"]
    mat_iris = mats["iris"]

    # Custom faceted heroic head: angular jawline, cheekbones, brow ridge, flat temples
    bm = bmesh.new()
    rings_def = [
        # (z, width_x, depth_fwd, depth_back, chin_pinch)
        (1.565, 0.056, 0.095, 0.060),  # Squared chin bottom
        (1.615, 0.092, 0.118, 0.095),  # Angular jaw
        (1.685, 0.116, 0.125, 0.122),  # Cheekbones
        (1.745, 0.118, 0.128, 0.132),  # Brow level
        (1.815, 0.110, 0.108, 0.128),  # Forehead
        (1.860, 0.072, 0.068, 0.090),  # Crown
    ]
    n_seg = 10
    ring_verts = []
    for z, rx, df, db in rings_def:
        verts = []
        for s in range(n_seg):
            ang = (s / n_seg) * math.pi * 2.0 - math.pi * 0.5
            ca, sa = math.cos(ang), math.sin(ang)
            ry = df if sa < 0 else db
            x = ca * rx
            y = sa * ry
            # Crisp jaw/chin forward jut & flatter side cheeks
            if z <= 1.62 and sa < -0.5:
                y -= 0.012
            verts.append(bm.verts.new((x, y, z)))
        ring_verts.append(verts)

    for i in range(len(ring_verts) - 1):
        for s in range(n_seg):
            sn = (s + 1) % n_seg
            bm.faces.new((ring_verts[i][s], ring_verts[i][sn], ring_verts[i + 1][sn], ring_verts[i + 1][s]))
    bm.faces.new(list(reversed(ring_verts[0])))
    bm.faces.new(ring_verts[-1])
    create_rigid_part("Head_Chiseled", bm, mat_skin, "Head", arm_obj, smooth=False)

    # 3D Sculpted Nose bridge + tip
    bm_nose = bmesh.new()
    nose_v = [
        bm_nose.verts.new((-0.016, -0.118, 1.735)),
        bm_nose.verts.new((0.016, -0.118, 1.735)),
        bm_nose.verts.new((0.022, -0.148, 1.665)),
        bm_nose.verts.new((-0.022, -0.148, 1.665)),
        bm_nose.verts.new((-0.018, -0.118, 1.655)),
        bm_nose.verts.new((0.018, -0.118, 1.655)),
    ]
    bm_nose.faces.new((nose_v[0], nose_v[1], nose_v[2], nose_v[3]))
    bm_nose.faces.new((nose_v[3], nose_v[2], nose_v[5], nose_v[4]))
    bm_nose.faces.new((nose_v[0], nose_v[3], nose_v[4]))
    bm_nose.faces.new((nose_v[1], nose_v[5], nose_v[2]))
    create_rigid_part("Head_Nose", bm_nose, mat_skin, "Head", arm_obj, smooth=False)

    # Crisp 3D Vitiligo skin patches hugging cheek/eye planes (concept art signature!)
    create_rigid_part("Vitiligo_R", bm_box(0.056, 0.012, 0.068, loc=(-0.066, -0.116, 1.702), rot=(0.08, 0, 0.34)), mat_vit, "Head", arm_obj)
    create_rigid_part("Vitiligo_L", bm_box(0.044, 0.012, 0.036, loc=(0.068, -0.116, 1.682), rot=(0.06, 0, -0.34)), mat_vit, "Head", arm_obj)

    # 3D Sculpted Brow Ridges (confident determined expression)
    create_rigid_part("Brow_R", bm_box(0.058, 0.022, 0.018, loc=(-0.050, -0.125, 1.738), rot=(0.1, -0.14, 0.25)), mat_hair, "Head", arm_obj)
    create_rigid_part("Brow_L", bm_box(0.058, 0.022, 0.018, loc=(0.050, -0.125, 1.738), rot=(0.1, 0.14, -0.25)), mat_hair, "Head", arm_obj)

    # Layered 3D Eyes (sclera + iris + glint)
    for sx, side in [(-1, "R"), (1, "L")]:
        ex = sx * 0.048
        create_rigid_part(f"Eye_Sclera_{side}", bm_box(0.040, 0.012, 0.024, loc=(ex, -0.122, 1.712), rot=(0, 0, -sx * 0.22)), mat_sclera, "Head", arm_obj)
        create_rigid_part(f"Eye_Iris_{side}", bm_box(0.020, 0.014, 0.020, loc=(ex * 0.96, -0.125, 1.712), rot=(0, 0, -sx * 0.22)), mat_iris, "Head", arm_obj)
        create_rigid_part(f"Eye_Glint_{side}", bm_box(0.008, 0.016, 0.008, loc=(ex * 0.96 + 0.006, -0.126, 1.718)), mat_sclera, "Head", arm_obj)

    # 3D Sculpted Beard & Mustache wrapping angular jaw!
    create_rigid_part("Beard_Chin", bm_box(0.118, 0.088, 0.068, loc=(0, -0.072, 1.592)), mat_hair, "Head", arm_obj)
    create_rigid_part("Beard_Jaw_R", bm_box(0.044, 0.105, 0.082, loc=(-0.086, -0.030, 1.622), rot=(0, 0.22, 0.18)), mat_hair, "Head", arm_obj)
    create_rigid_part("Beard_Jaw_L", bm_box(0.044, 0.105, 0.082, loc=(0.086, -0.030, 1.622), rot=(0, -0.22, -0.18)), mat_hair, "Head", arm_obj)
    create_rigid_part("Mustache", bm_box(0.092, 0.028, 0.020, loc=(0, -0.120, 1.638)), mat_hair, "Head", arm_obj)
    create_rigid_part("Soul_Patch", bm_box(0.034, 0.024, 0.028, loc=(0, -0.114, 1.608)), mat_hair, "Head", arm_obj)

    # Ears + gold hoop earring on right ear
    create_rigid_part("Ear_R", bm_box(0.022, 0.040, 0.064, loc=(-0.120, 0.008, 1.695)), mat_skin, "Head", arm_obj)
    create_rigid_part("Ear_L", bm_box(0.022, 0.040, 0.064, loc=(0.120, 0.008, 1.695)), mat_skin, "Head", arm_obj)
    create_rigid_part("Earring_R", bm_cyl(0.022, 0.022, 0.010, segs=8, loc=(-0.128, 0.005, 1.648), rot=(0, math.pi * 0.5, 0)), mat_gold, "Head", arm_obj)

    # Hair cap + dynamic layered curved dreadlocks with golden rings
    create_rigid_part("Hair_Crown", bm_sphere(0.126, segs=10, rings=6, loc=(0, 0.026, 1.792), scale=(1.04, 1.12, 0.66)), mat_hair, "Head", arm_obj, smooth=False)

    def add_dread(idx, pts, r_start, r_end, has_bead=False):
        rings = []
        n = len(pts)
        for i, p in enumerate(pts):
            t = i / max(1, n - 1)
            rad = r_start * (1.0 - t) + r_end * t
            d = (Vector(pts[min(i + 1, n - 1)]) - Vector(pts[max(i - 1, 0)])).normalized()
            rot = d.to_track_quat("Z", "Y").to_euler()
            rings.append((p, rad, rad, rot, t, 6))
        build_loft_mesh(f"Dread_{idx}", rings, mat_hair, arm_obj, lambda _: {"Head": 1.0}, uv_mode="flat", smooth=False)
        if has_bead:
            mid = Vector(pts[len(pts) // 2])
            d_mid = (Vector(pts[-1]) - Vector(pts[0])).normalized()
            rot_m = d_mid.to_track_quat("Z", "Y").to_euler()
            create_rigid_part(f"DreadBead_{idx}", bm_cyl(r_start * 1.18, r_start * 1.18, 0.032, segs=6, loc=mid, rot=rot_m), mat_gold, "Head", arm_obj)

    dread_paths = [
        ([(-0.08, -0.07, 1.835), (-0.145, 0.00, 1.805), (-0.185, 0.10, 1.665)], 0.030, 0.018, True),
        ([(-0.03, -0.08, 1.855), (-0.075, 0.03, 1.855), (-0.105, 0.16, 1.705)], 0.029, 0.017, False),
        ([(0.03, -0.08, 1.855), (0.045, 0.03, 1.855), (0.035, 0.17, 1.695)], 0.030, 0.018, True),
        ([(0.08, -0.07, 1.835), (0.145, 0.01, 1.805), (0.180, 0.11, 1.665)], 0.029, 0.017, False),
        ([(-0.125, -0.01, 1.795), (-0.162, 0.04, 1.675), (-0.155, 0.09, 1.565)], 0.028, 0.016, True),
        ([(0.125, -0.01, 1.795), (0.162, 0.04, 1.675), (0.155, 0.09, 1.565)], 0.028, 0.016, False),
        ([(-0.10, 0.085, 1.79), (-0.13, 0.18, 1.68), (-0.12, 0.22, 1.545)], 0.030, 0.018, False),
        ([(-0.04, 0.105, 1.80), (-0.05, 0.20, 1.68), (-0.05, 0.23, 1.535)], 0.032, 0.019, True),
        ([(0.04, 0.105, 1.80), (0.05, 0.20, 1.68), (0.05, 0.23, 1.535)], 0.032, 0.019, False),
        ([(0.10, 0.085, 1.79), (0.13, 0.18, 1.68), (0.12, 0.22, 1.545)], 0.030, 0.018, True),
        ([(0.00, 0.125, 1.76), (0.00, 0.21, 1.62), (0.00, 0.24, 1.50)], 0.032, 0.018, True),
    ]
    for i, (pts, rs, re, bead) in enumerate(dread_paths):
        add_dread(i, pts, rs, re, bead)


# ---------------------------------------------------------------------------
# Battle Mage Body & Outfit Details
# ---------------------------------------------------------------------------
def build_character_meshes(arm_obj, textures):
    tex_cape, tex_chest, tex_flap_teal, tex_flap_purple = textures

    mats = {
        "cape": make_material("Mat_Cape", image=tex_cape, roughness=0.82, double_sided=True),
        "chest": make_material("Mat_Chest", image=tex_chest, roughness=0.76),
        "flap_teal": make_material("Mat_FlapTeal", image=tex_flap_teal, roughness=0.80, double_sided=True),
        "flap_purple": make_material("Mat_FlapPurple", image=tex_flap_purple, roughness=0.80, double_sided=True),
        "sleeve": make_material("Mat_Sleeve", base_color=hex_to_rgba("#1e356d"), roughness=0.78),
        "forearm": make_material("Mat_Forearm", base_color=hex_to_rgba("#623cb0"), roughness=0.70),
        "skin": make_material("Mat_Skin", base_color=hex_to_rgba("#ba794d"), roughness=0.72),
        "vitiligo": make_material("Mat_Vitiligo", base_color=hex_to_rgba("#f0d2b0"), roughness=0.72),
        "hair": make_material("Mat_Hair", base_color=hex_to_rgba("#211610"), roughness=0.88),
        "sclera": make_material("Mat_Sclera", base_color=hex_to_rgba("#fffaf0"), roughness=0.4),
        "iris": make_material("Mat_Iris", base_color=hex_to_rgba("#1b120e"), roughness=0.3),
        "gold": make_material("Mat_Gold", base_color=hex_to_rgba("#f2c24b"), roughness=0.25, metallic=0.82),
        "steel": make_material("Mat_Steel", base_color=hex_to_rgba("#7a86ab"), roughness=0.32, metallic=0.74),
        "leather": make_material("Mat_Leather", base_color=hex_to_rgba("#6b4022"), roughness=0.80),
        "glove": make_material("Mat_Glove", base_color=hex_to_rgba("#2b2633"), roughness=0.85),
        "boots": make_material("Mat_Boots", base_color=hex_to_rgba("#82522d"), roughness=0.74),
        "sole": make_material("Mat_Sole", base_color=hex_to_rgba("#241b16"), roughness=0.90),
        "pants": make_material("Mat_Pants", base_color=hex_to_rgba("#202736"), roughness=0.86),
        "teal": make_material("Mat_Teal", base_color=hex_to_rgba("#19ccc6"), roughness=0.70),
        "blade": make_material(
            "Mat_ArcaneBlade",
            base_color=hex_to_rgba("#10b5ff"),
            roughness=0.14,
            metallic=0.12,
            emission=hex_to_rgba("#0ea8ff"),
            emission_strength=1.5,
        ),
        "blade_core": make_material(
            "Mat_ArcaneBladeCore",
            base_color=hex_to_rgba("#9cf6ff"),
            roughness=0.10,
            emission=hex_to_rgba("#64f4ff"),
            emission_strength=2.1,
        ),
        "potion": make_material(
            "Mat_Potion",
            base_color=hex_to_rgba("#c05cff"),
            roughness=0.12,
            emission=hex_to_rgba("#d954ff"),
            emission_strength=1.7,
        ),
        "potion_gold": make_material(
            "Mat_PotionGold",
            base_color=hex_to_rgba("#ffd24c"),
            roughness=0.14,
            emission=hex_to_rgba("#ffa826"),
            emission_strength=1.5,
        ),
        "brooch": make_material(
            "Mat_BroochGem",
            base_color=hex_to_rgba("#2cf0ff"),
            roughness=0.18,
            emission=hex_to_rgba("#17b8e6"),
            emission_strength=1.6,
        ),
        "cork": make_material("Mat_Cork", base_color=hex_to_rgba("#9e7246"), roughness=0.92),
    }

    # 1. CHISELED HEAD & DREADLOCKS
    build_chiseled_head(arm_obj, mats)

    # 2. HEROIC V-TAPER TORSO & NECK
    def torso_weights(co):
        if co.z < 1.00:
            return {"Hips": 1.0}
        elif co.z < 1.14:
            t = (co.z - 1.00) / 0.14
            return {"Hips": 1.0 - t, "Spine": t}
        elif co.z < 1.32:
            t = (co.z - 1.14) / 0.18
            return {"Spine": 1.0 - t, "Chest": t}
        else:
            return {"Chest": 1.0}

    torso_rings = [
        ((0, 0, 0.87), 0.172, 0.126, None, 0.0, 10),
        ((0, 0, 0.99), 0.162, 0.124, None, 0.18, 10),
        ((0, 0, 1.15), 0.185, 0.138, None, 0.44, 10),
        ((0, 0, 1.35), 0.236, 0.156, None, 0.74, 10),
        ((0, 0, 1.50), 0.248, 0.150, None, 0.90, 10),
        ((0, 0, 1.55), 0.100, 0.092, None, 0.98, 10),
    ]
    build_loft_mesh("BattleMage_Torso", torso_rings, mats["chest"], arm_obj, torso_weights, uv_mode="cyl", smooth=False)
    create_rigid_part("Neck", bm_cyl(0.056, 0.070, 0.12, segs=8, loc=(0, 0, 1.56)), mats["skin"], "Chest", arm_obj, smooth=False)

    # Voluminous sculpted turquoise cowl folds + brooch medallion
    scarf_rings = [
        ((0, 0.008, 1.41), 0.266, 0.184, None, 0.1, 10),
        ((0, 0.008, 1.47), 0.258, 0.178, None, 0.4, 10),
        ((0, 0.008, 1.53), 0.205, 0.160, None, 0.75, 10),
        ((0, 0.008, 1.56), 0.128, 0.118, None, 1.0, 10),
    ]
    build_loft_mesh("Shoulder_Cowl", scarf_rings, mats["teal"], arm_obj, lambda _: {"Chest": 1.0}, uv_mode="flat", smooth=False)
    create_rigid_part("Brooch_Ring", bm_cyl(0.064, 0.064, 0.036, segs=8, loc=(-0.105, -0.184, 1.45), rot=(math.pi * 0.5, 0, -0.22)), mats["gold"], "Chest", arm_obj)
    create_rigid_part("Brooch_Gem", bm_cyl(0.042, 0.042, 0.044, segs=6, loc=(-0.105, -0.190, 1.45), rot=(math.pi * 0.5, 0, -0.22)), mats["brooch"], "Chest", arm_obj)

    # Waist belt + 3D HOLLOW-FRAME GOLDEN BUCKLE (4 bars + prong!)
    belt_rings = [
        ((0, 0, 0.96), 0.186, 0.146, None, 0.0, 10),
        ((0, 0, 1.045), 0.184, 0.144, None, 1.0, 10),
    ]
    build_loft_mesh("Belt", belt_rings, mats["leather"], arm_obj, lambda _: {"Spine": 1.0}, uv_mode="flat", smooth=False)
    create_rigid_part("Buckle_Top", bm_box(0.112, 0.026, 0.018, loc=(0, -0.156, 1.040)), mats["gold"], "Spine", arm_obj)
    create_rigid_part("Buckle_Bot", bm_box(0.112, 0.026, 0.018, loc=(0, -0.156, 0.966)), mats["gold"], "Spine", arm_obj)
    create_rigid_part("Buckle_L", bm_box(0.020, 0.026, 0.092, loc=(0.048, -0.156, 1.003)), mats["gold"], "Spine", arm_obj)
    create_rigid_part("Buckle_R", bm_box(0.020, 0.026, 0.092, loc=(-0.048, -0.156, 1.003)), mats["gold"], "Spine", arm_obj)
    create_rigid_part("Buckle_Prong", bm_box(0.012, 0.030, 0.056, loc=(0, -0.158, 1.003)), mats["gold"], "Spine", arm_obj)

    # Diagonal chest baldric straps
    create_rigid_part("Cross_Strap_F1", bm_box(0.042, 0.022, 0.44, loc=(0.0, -0.156, 1.25), rot=(0, 0.54, 0)), mats["leather"], "Chest", arm_obj)
    create_rigid_part("Cross_Strap_F2", bm_box(0.034, 0.020, 0.42, loc=(0.0, -0.156, 1.25), rot=(0, -0.54, 0)), mats["leather"], "Chest", arm_obj)
    create_rigid_part("Cross_Strap_B", bm_box(0.042, 0.022, 0.44, loc=(0.0, 0.155, 1.25), rot=(0, -0.54, 0)), mats["leather"], "Chest", arm_obj)

    # Right-hip leather pouch with flap & gold clasp (-X)
    create_rigid_part("Side_Pouch", bm_box(0.125, 0.098, 0.135, loc=(-0.215, -0.105, 0.915), rot=(0, 0, 0.25)), mats["leather"], "Hips", arm_obj)
    create_rigid_part("Side_Pouch_Flap", bm_box(0.132, 0.104, 0.042, loc=(-0.216, -0.108, 0.962), rot=(0.08, 0, 0.25)), mats["boots"], "Hips", arm_obj)
    create_rigid_part("Side_Pouch_Clasp", bm_box(0.032, 0.026, 0.038, loc=(-0.238, -0.156, 0.935)), mats["gold"], "Hips", arm_obj)

    # Detailed Glass Potion Flasks with neck, gold collar & cork (+X)
    create_rigid_part("Potion_Strap", bm_cyl(0.014, 0.014, 0.10, segs=6, loc=(0.242, -0.085, 0.94)), mats["leather"], "Hips", arm_obj)
    create_rigid_part("Potion_Cork", bm_cyl(0.020, 0.018, 0.028, segs=6, loc=(0.268, -0.095, 0.905)), mats["cork"], "Hips", arm_obj)
    create_rigid_part("Potion_Neck", bm_cyl(0.026, 0.032, 0.040, segs=8, loc=(0.268, -0.095, 0.872)), mats["gold"], "Hips", arm_obj)
    create_rigid_part("Potion_Body", bm_sphere(0.068, segs=8, rings=6, loc=(0.272, -0.098, 0.805)), mats["potion"], "Hips", arm_obj, smooth=False)
    create_rigid_part("Potion_Sub_Cork", bm_cyl(0.014, 0.012, 0.022, segs=6, loc=(0.245, -0.145, 0.785)), mats["cork"], "Hips", arm_obj)
    create_rigid_part("Potion_Sub", bm_sphere(0.046, segs=8, rings=5, loc=(0.245, -0.148, 0.725)), mats["potion_gold"], "Hips", arm_obj, smooth=False)

    # Layered sculpted metallic left pauldron (+X) with gold rim
    create_rigid_part("Pauldron_L", bm_sphere(0.150, segs=8, rings=5, loc=(0.258, 0.004, 1.485), scale=(1.22, 1.15, 0.56)), mats["steel"], "Chest", arm_obj, smooth=False)
    create_rigid_part("Pauldron_L2", bm_sphere(0.124, segs=8, rings=5, loc=(0.296, 0.006, 1.418), scale=(1.04, 1.04, 0.48)), mats["steel"], "Arm_L", arm_obj, smooth=False)
    create_rigid_part("Pauldron_Rim", bm_cyl(0.142, 0.148, 0.026, segs=8, loc=(0.260, 0.004, 1.458), rot=(0, 0.24, 0)), mats["gold"], "Chest", arm_obj)

    # 3. LAYERED ASYMMETRIC SPLIT COAT FLAPS (Revealing baggy trousers & knee folds!)
    build_flap_mesh(
        "Flap_FrontL",
        [(0.032, -0.146, 0.968), (0.118, -0.136, 0.968), (0.184, -0.075, 0.968)],
        [(0.056, -0.178, 0.545), (0.145, -0.164, 0.525), (0.218, -0.088, 0.555)],
        mats["flap_teal"], arm_obj,
        lambda co: {"Hips": 0.65, "Leg_L": 0.35} if co.z < 0.80 else {"Hips": 1.0},
    )
    build_flap_mesh(
        "Flap_FrontR",
        [(-0.184, -0.075, 0.968), (-0.118, -0.136, 0.968), (-0.032, -0.146, 0.968)],
        [(-0.218, -0.088, 0.585), (-0.145, -0.164, 0.565), (-0.056, -0.178, 0.595)],
        mats["flap_purple"], arm_obj,
        lambda co: {"Hips": 0.65, "Leg_R": 0.35} if co.z < 0.80 else {"Hips": 1.0},
    )
    build_flap_mesh(
        "Flap_SideL",
        [(0.182, -0.05, 0.968), (0.190, 0.04, 0.968), (0.165, 0.12, 0.968)],
        [(0.236, -0.06, 0.575), (0.250, 0.04, 0.555), (0.218, 0.135, 0.575)],
        mats["flap_purple"], arm_obj,
        lambda co: {"Hips": 0.72, "Leg_L": 0.28} if co.z < 0.82 else {"Hips": 1.0},
    )
    build_flap_mesh(
        "Flap_SideR",
        [(-0.165, 0.12, 0.968), (-0.190, 0.04, 0.968), (-0.182, -0.05, 0.968)],
        [(-0.218, 0.135, 0.575), (-0.250, 0.04, 0.555), (-0.236, -0.06, 0.575)],
        mats["flap_teal"], arm_obj,
        lambda co: {"Hips": 0.72, "Leg_R": 0.28} if co.z < 0.82 else {"Hips": 1.0},
    )

    # 4. STRICTLY VERTICAL CONTINUOUS ARMS + VAMBRACES + FINGERLESS GLOVES
    for side, sx in [("L", 1.0), ("R", -1.0)]:
        ax = sx * 0.245

        def make_arm_w(s_name):
            def wf(co):
                if co.z > 1.26:
                    return {f"Arm_{s_name}": 1.0}
                elif co.z > 1.12:
                    t = (1.26 - co.z) / 0.14
                    return {f"Arm_{s_name}": 1.0 - t, f"Forearm_{s_name}": t}
                elif co.z > 0.95:
                    return {f"Forearm_{s_name}": 1.0}
                else:
                    return {f"Hand_{s_name}": 1.0}
            return wf

        arm_rings = [
            ((ax, 0, 1.47), 0.082, 0.082, None, 0.0, 8),
            ((ax, 0, 1.33), 0.066, 0.066, None, 0.25, 8),
            ((ax, 0, 1.19), 0.056, 0.056, None, 0.5, 8),
            ((ax, 0, 1.05), 0.056, 0.056, None, 0.75, 8),
            ((ax, 0, 0.93), 0.045, 0.045, None, 1.0, 8),
        ]
        build_loft_mesh(f"Arm_Tube_{side}", arm_rings, mats["sleeve"], arm_obj, make_arm_w(side), uv_mode="flat", smooth=False)

        # Contoured purple vambrace with raised gold rim
        vamb_rings = [
            ((ax, 0, 1.12), 0.064, 0.064, None, 0.0, 8),
            ((ax, 0, 0.95), 0.054, 0.054, None, 1.0, 8),
        ]
        build_loft_mesh(f"Vambrace_{side}", vamb_rings, mats["forearm"], arm_obj, lambda _, s=side: {f"Forearm_{s}": 1.0}, uv_mode="flat", smooth=False)
        create_rigid_part(f"Cuff_Gold_{side}", bm_cyl(0.058, 0.062, 0.032, segs=8, loc=(ax, 0, 0.965)), mats["gold"], f"Forearm_{side}", arm_obj)

        # Dark fingerless mage glove + brown fingertips/thumb!
        create_rigid_part(f"Glove_{side}", bm_box(0.072, 0.082, 0.075, loc=(ax, -0.004, 0.892)), mats["glove"], f"Hand_{side}", arm_obj)
        create_rigid_part(f"Fingers_{side}", bm_box(0.064, 0.068, 0.042, loc=(ax, -0.006, 0.842)), mats["skin"], f"Hand_{side}", arm_obj)
        create_rigid_part(f"Thumb_{side}", bm_box(0.026, 0.032, 0.042, loc=(ax - sx * 0.038, -0.028, 0.868)), mats["skin"], f"Hand_{side}", arm_obj)

    # 5. STRICTLY VERTICAL BAGGY TROUSERS + CONTOURED ADVENTURE BOOTS (Feet flat at Z=0!)
    for side, sx in [("L", 1.0), ("R", -1.0)]:
        lx = sx * 0.115

        def make_leg_w(s_name):
            def wf(co):
                if co.z > 0.57:
                    return {f"Leg_{s_name}": 1.0}
                elif co.z > 0.43:
                    t = (0.57 - co.z) / 0.14
                    return {f"Leg_{s_name}": 1.0 - t, f"Shin_{s_name}": t}
                else:
                    return {f"Shin_{s_name}": 1.0}
            return wf

        pants_rings = [
            ((lx, 0.0, 0.94), 0.104, 0.108, None, 0.0, 8),
            ((lx, 0.0, 0.72), 0.114, 0.118, None, 0.45, 8),
            ((lx, -0.008, 0.56), 0.100, 0.108, None, 0.78, 8),
            ((lx, 0.0, 0.45), 0.076, 0.080, None, 1.0, 8),
        ]
        build_loft_mesh(f"Pants_{side}", pants_rings, mats["pants"], arm_obj, make_leg_w(side), uv_mode="flat", smooth=False)

        # Contoured adventure boot (angled shin, flared top cuff, ankle strap, snug sole)
        boot_rings = [
            ((lx, 0.0, 0.49), 0.094, 0.098, None, 0.0, 8),
            ((lx, 0.0, 0.41), 0.084, 0.088, None, 0.25, 8),
            ((lx, 0.006, 0.22), 0.068, 0.076, None, 0.72, 8),
            ((lx, -0.015, 0.09), 0.068, 0.098, None, 1.0, 8),
        ]
        build_loft_mesh(f"Boot_Shaft_{side}", boot_rings, mats["boots"], arm_obj, lambda _, s=side: {f"Shin_{s}": 1.0}, uv_mode="flat", smooth=False)
        create_rigid_part(f"Boot_Cuff_{side}", bm_cyl(0.106, 0.090, 0.072, segs=8, loc=(lx, 0, 0.475)), mats["leather"], f"Shin_{side}", arm_obj)
        create_rigid_part(f"Boot_Strap_{side}", bm_cyl(0.078, 0.078, 0.028, segs=8, loc=(lx, 0.004, 0.19)), mats["leather"], f"Shin_{side}", arm_obj)
        create_rigid_part(f"Boot_Buckle_{side}", bm_box(0.032, 0.026, 0.032, loc=(lx + sx * 0.066, -0.025, 0.19)), mats["gold"], f"Shin_{side}", arm_obj)
        # Snug arched vamp + heel/sole that fits INSIDE the boot footprint (no paddle!)
        create_rigid_part(f"Boot_Foot_{side}", bm_box(0.118, 0.220, 0.072, loc=(lx, -0.048, 0.058)), mats["boots"], f"Shin_{side}", arm_obj)
        create_rigid_part(f"Boot_Toe_{side}", bm_box(0.108, 0.068, 0.052, loc=(lx, -0.155, 0.048), rot=(0.22, 0, 0)), mats["boots"], f"Shin_{side}", arm_obj)
        create_rigid_part(f"Boot_Sole_{side}", bm_box(0.120, 0.236, 0.026, loc=(lx, -0.052, 0.013)), mats["sole"], f"Shin_{side}", arm_obj)

    # 6. HEROIC BROAD LÂMINA ARCANA (Right Hand -X, pointing straight FORWARD -Y)
    sword_origin = Vector((-0.245, -0.04, 0.855))
    sword_rot = (math.pi * 0.42, 0.0, 0.0)
    sw_m = Matrix.Translation(sword_origin) @ Euler(sword_rot, "XYZ").to_matrix().to_4x4()

    def sword_part(name, bm, mat):
        bmesh.ops.transform(bm, matrix=sw_m, verts=bm.verts)
        create_rigid_part(name, bm, mat, "Hand_R", arm_obj, smooth=False)

    sword_part("Sword_Grip", bm_cyl(0.024, 0.024, 0.24, segs=6, loc=(0, 0, -0.07)), mats["leather"])
    sword_part("Sword_Pommel", bm_sphere(0.044, segs=6, rings=4, loc=(0, 0, -0.195)), mats["gold"])
    sword_part("Sword_Guard", bm_box(0.32, 0.062, 0.058, loc=(0, 0, 0.062)), mats["gold"])
    sword_part("Sword_GuardWingL", bm_box(0.09, 0.050, 0.088, loc=(0.175, 0, 0.095), rot=(0, -0.58, 0)), mats["gold"])
    sword_part("Sword_GuardWingR", bm_box(0.09, 0.050, 0.088, loc=(-0.175, 0, 0.095), rot=(0, 0.58, 0)), mats["gold"])
    sword_part("Sword_Gem", bm_sphere(0.038, segs=6, rings=4, loc=(0, 0, 0.062), scale=(1.0, 1.4, 1.0)), mats["blade_core"])

    bm_blade = bmesh.new()
    blade_secs = [
        (0.092, 0.088, 0.028),
        (0.40, 0.094, 0.030),
        (0.86, 0.070, 0.022),
        (1.18, 0.002, 0.002),
    ]
    b_rings = []
    for z, w, t in blade_secs:
        b_rings.append([
            bm_blade.verts.new((-w, 0, z)),
            bm_blade.verts.new((0, -t, z)),
            bm_blade.verts.new((w, 0, z)),
            bm_blade.verts.new((0, t, z)),
        ])
    for i in range(len(b_rings) - 1):
        for s in range(4):
            sn = (s + 1) % 4
            bm_blade.faces.new((b_rings[i][s], b_rings[i][sn], b_rings[i + 1][sn], b_rings[i + 1][s]))
    bm_blade.faces.new(list(reversed(b_rings[0])))
    sword_part("Sword_Blade", bm_blade, mats["blade"])
    sword_part("Sword_BladeCore", bm_box(0.042, 0.052, 0.80, loc=(0, 0, 0.50)), mats["blade_core"])

    # 7. PLEATED ASYMMETRIC SPIRAL RUNE CAPE
    bm_cape = bmesh.new()
    rows = 12
    cols = 10
    verts_grid = []
    for r in range(rows + 1):
        v = 1.0 - (r / rows)
        drop = 1.0 - v
        z = 1.52 - drop * 1.16
        half_w = 0.25 + drop * 0.35
        row_v = []
        for c in range(cols + 1):
            u = c / cols
            ang = (u - 0.5) * math.pi * (0.94 if v > 0.78 else 0.74)
            x = math.sin(ang) * half_w * 1.12
            wrap_y = (0.148 if v > 0.75 else 0.168) + drop * 0.22
            shoulder_hug = (1.0 - math.cos(ang)) * (0.24 * v)
            fold = math.sin(u * math.pi * 6.0) * 0.036 * (0.24 + drop * 0.76)
            asym_drop = (u - 0.5) * 0.10 * drop
            row_v.append(bm_cape.verts.new((x, wrap_y - shoulder_hug + fold, z - asym_drop)))
        verts_grid.append(row_v)

    uv_layer = bm_cape.loops.layers.uv.new("UVMap")
    for r in range(rows):
        for c in range(cols):
            f = bm_cape.faces.new((verts_grid[r][c], verts_grid[r + 1][c], verts_grid[r + 1][c + 1], verts_grid[r][c + 1]))
            f.smooth = False
            for loop, uv in zip(f.loops, [
                (c / cols, 1.0 - r / rows),
                (c / cols, 1.0 - (r + 1) / rows),
                ((c + 1) / cols, 1.0 - (r + 1) / rows),
                ((c + 1) / cols, 1.0 - r / rows),
            ]):
                loop[uv_layer].uv = uv

    bmesh.ops.recalc_face_normals(bm_cape, faces=bm_cape.faces)
    cape_mesh = bpy.data.meshes.new("BattleMage_Cape")
    bm_cape.to_mesh(cape_mesh)
    bm_cape.free()
    cape_obj = bpy.data.objects.new("BattleMage_Cape", cape_mesh)
    bpy.context.collection.objects.link(cape_obj)
    cape_obj.data.materials.append(mats["cape"])
    cape_obj.parent = arm_obj

    vg1 = cape_obj.vertex_groups.new(name="Cape1")
    vg2 = cape_obj.vertex_groups.new(name="Cape2")
    vg3 = cape_obj.vertex_groups.new(name="Cape3")
    for v in cape_obj.data.vertices:
        t = max(0.0, min(1.0, (1.52 - v.co.z) / 1.22))
        if t < 0.34:
            w1, w2, w3 = 1.0, t / 0.34 * 0.35, 0.0
        elif t < 0.72:
            k = (t - 0.34) / 0.38
            w1, w2, w3 = (1.0 - k) * 0.65, 1.0, k * 0.55
        else:
            k = (t - 0.72) / 0.28
            w1, w2, w3 = 0.0, (1.0 - k) * 0.45, 0.55 + k * 0.45
        s = w1 + w2 + w3
        vg1.add([v.index], w1 / s, "REPLACE")
        vg2.add([v.index], w2 / s, "REPLACE")
        vg3.add([v.index], w3 / s, "REPLACE")

    mod_c = cape_obj.modifiers.new(name="Armature", type="ARMATURE")
    mod_c.object = arm_obj


# ---------------------------------------------------------------------------
# 10 Clean Anatomically Verified Animations (align_roll((0, -1, 0))!)
# Remember:
#   Downward bones (Leg, Shin, Arm, Forearm, Cape):
#     +rx = FORWARD (-Y), -rx = BACKWARD (+Y)
#     Shin knee bend MUST be -rx!
#     Forearm elbow bend MUST be +rx!
#     Cape billow back MUST be -rx!
#     Arm_L flare out = -rz, Arm_R flare out = +rz!
#   Upward bones (Hips, Spine, Chest, Head):
#     +rx = lean FORWARD (-Y), -rx = lean BACKWARD (+Y)
#     ry  = twist LEFT/RIGHT around spine!
# ---------------------------------------------------------------------------
def build_animations(arm_obj):
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="POSE")
    arm_obj.animation_data_create()

    for pb in arm_obj.pose.bones:
        pb.rotation_mode = "XYZ"

    def reset_pose():
        for pb in arm_obj.pose.bones:
            pb.rotation_euler = (0.0, 0.0, 0.0)
            pb.location = (0.0, 0.0, 0.0)

    def key_pose(frame, pose_rot=None, pose_loc=None):
        reset_pose()
        if pose_rot:
            for bname, rot in pose_rot.items():
                if bname in arm_obj.pose.bones:
                    arm_obj.pose.bones[bname].rotation_euler = rot
        if pose_loc:
            for bname, loc in pose_loc.items():
                if bname in arm_obj.pose.bones:
                    arm_obj.pose.bones[bname].location = loc
        for pb in arm_obj.pose.bones:
            pb.keyframe_insert(data_path="rotation_euler", frame=frame)
            if pb.name in ("Hips", "Root"):
                pb.keyframe_insert(data_path="location", frame=frame)

    def make_action(name, keyframes):
        act = bpy.data.actions.new(name=name)
        act.use_fake_user = True
        arm_obj.animation_data.action = act
        for frame, rots, locs in keyframes:
            key_pose(frame, rots, locs)
        track = arm_obj.animation_data.nla_tracks.new()
        track.name = name
        strip = track.strips.new(name, int(keyframes[0][0]), act)
        strip.action_frame_start = keyframes[0][0]
        strip.action_frame_end = keyframes[-1][0]
        return act

    idle_base = {
        "Hips": (0.02, -0.10, 0.0), "Spine": (0.03, 0.05, 0.0), "Chest": (0.03, 0.08, 0.0), "Head": (-0.04, -0.04, 0.0),
        "Leg_L": (0.08, 0, -0.04), "Shin_L": (-0.12, 0, 0), "Leg_R": (-0.06, 0, 0.04), "Shin_R": (-0.08, 0, 0),
        "Arm_L": (0.12, 0, -0.16), "Forearm_L": (0.34, 0, 0),
        "Arm_R": (-0.08, 0, 0.18), "Forearm_R": (0.28, 0, 0),
    }

    # 1. Idle (48f — athletic heroic stance + gentle cape wave)
    make_action("Idle", [
        (1,  {**idle_base, "Cape1": (-0.08, 0, 0), "Cape2": (-0.06, 0, 0), "Cape3": (-0.04, 0, 0)}, {"Hips": (0, 0, 0)}),
        (13, {**idle_base, "Spine": (0.01, 0.05, 0), "Chest": (0.01, 0.08, 0), "Arm_L": (0.16, 0, -0.19), "Cape1": (-0.15, 0, 0.03), "Cape2": (-0.08, 0, 0), "Cape3": (-0.03, 0, -0.02)}, {"Hips": (0, 0, 0.014)}),
        (25, {**idle_base, "Spine": (0.04, 0.05, 0), "Chest": (0.04, 0.08, 0), "Cape1": (-0.10, 0, 0.01), "Cape2": (-0.14, 0, 0.04), "Cape3": (-0.10, 0, 0.02)}, {"Hips": (0, 0, -0.008)}),
        (37, {**idle_base, "Spine": (0.01, 0.05, 0), "Chest": (0.01, 0.08, 0), "Cape1": (-0.06, 0, -0.02), "Cape2": (-0.10, 0, 0.02), "Cape3": (-0.12, 0, 0.03)}, {"Hips": (0, 0, 0.010)}),
        (49, {**idle_base, "Cape1": (-0.08, 0, 0), "Cape2": (-0.06, 0, 0), "Cape3": (-0.04, 0, 0)}, {"Hips": (0, 0, 0)}),
    ])

    # 2. Run (16f — 100% straight forward/back leg & knee mechanics, zero sideways wobble!)
    make_action("Run", [
        (1,  {  # Contact L fwd
            "Hips": (0.08, 0.14, 0), "Spine": (0.14, -0.10, 0), "Chest": (0.10, -0.14, 0), "Head": (-0.22, 0.10, 0),
            "Leg_L": (0.72, 0, 0), "Shin_L": (-0.22, 0, 0),
            "Leg_R": (-0.64, 0, 0), "Shin_R": (-0.42, 0, 0),
            "Arm_L": (0.62, 0, -0.14), "Forearm_L": (0.68, 0, 0),
            "Arm_R": (-0.48, 0, 0.24), "Forearm_R": (0.34, 0, 0),
            "Cape1": (-0.52, 0, 0.04), "Cape2": (-0.28, 0, 0.03), "Cape3": (-0.16, 0, 0),
        }, {"Hips": (0, 0.01, 0)}),
        (3,  {  # Down recoil
            "Hips": (0.10, 0.08, 0), "Spine": (0.16, -0.06, 0), "Chest": (0.12, -0.08, 0), "Head": (-0.26, 0.06, 0),
            "Leg_L": (0.48, 0, 0), "Shin_L": (-0.62, 0, 0),
            "Leg_R": (-0.36, 0, 0), "Shin_R": (-0.88, 0, 0),
            "Arm_L": (0.34, 0, -0.16), "Forearm_L": (0.62, 0, 0),
            "Arm_R": (-0.42, 0, 0.26), "Forearm_R": (0.30, 0, 0),
            "Cape1": (-0.62, 0, 0.02), "Cape2": (-0.34, 0, 0.04), "Cape3": (-0.22, 0, 0.02),
        }, {"Hips": (0, -0.045, 0)}),
        (5,  {  # Passing
            "Hips": (0.08, 0.0, 0), "Spine": (0.14, 0.0, 0), "Chest": (0.10, 0.0, 0), "Head": (-0.22, 0.0, 0),
            "Leg_L": (0.06, 0, 0), "Shin_L": (-0.34, 0, 0),
            "Leg_R": (0.28, 0, 0), "Shin_R": (-1.12, 0, 0),
            "Arm_L": (-0.08, 0, -0.15), "Forearm_L": (0.52, 0, 0),
            "Arm_R": (-0.34, 0, 0.24), "Forearm_R": (0.32, 0, 0),
            "Cape1": (-0.56, 0, -0.02), "Cape2": (-0.36, 0, 0.0), "Cape3": (-0.20, 0, 0.02),
        }, {"Hips": (0, 0.015, 0)}),
        (7,  {  # Up drive
            "Hips": (0.07, -0.08, 0), "Spine": (0.13, 0.06, 0), "Chest": (0.09, 0.08, 0), "Head": (-0.20, -0.06, 0),
            "Leg_L": (-0.44, 0, 0), "Shin_L": (-0.18, 0, 0),
            "Leg_R": (0.60, 0, 0), "Shin_R": (-0.58, 0, 0),
            "Arm_L": (-0.42, 0, -0.14), "Forearm_L": (0.48, 0, 0),
            "Arm_R": (-0.26, 0, 0.22), "Forearm_R": (0.36, 0, 0),
            "Cape1": (-0.48, 0, -0.04), "Cape2": (-0.30, 0, -0.03), "Cape3": (-0.22, 0, 0),
        }, {"Hips": (0, 0.055, 0)}),
        (9,  {  # Contact R fwd
            "Hips": (0.08, -0.14, 0), "Spine": (0.14, 0.10, 0), "Chest": (0.10, 0.14, 0), "Head": (-0.22, -0.10, 0),
            "Leg_L": (-0.64, 0, 0), "Shin_L": (-0.42, 0, 0),
            "Leg_R": (0.72, 0, 0), "Shin_R": (-0.22, 0, 0),
            "Arm_L": (-0.56, 0, -0.14), "Forearm_L": (0.44, 0, 0),
            "Arm_R": (-0.20, 0, 0.20), "Forearm_R": (0.38, 0, 0),
            "Cape1": (-0.52, 0, -0.04), "Cape2": (-0.28, 0, -0.03), "Cape3": (-0.16, 0, 0),
        }, {"Hips": (0, 0.01, 0)}),
        (11, {  # Down recoil R
            "Hips": (0.10, -0.08, 0), "Spine": (0.16, 0.06, 0), "Chest": (0.12, 0.08, 0), "Head": (-0.26, -0.06, 0),
            "Leg_L": (-0.36, 0, 0), "Shin_L": (-0.88, 0, 0),
            "Leg_R": (0.48, 0, 0), "Shin_R": (-0.62, 0, 0),
            "Arm_L": (-0.32, 0, -0.16), "Forearm_L": (0.48, 0, 0),
            "Arm_R": (-0.28, 0, 0.24), "Forearm_R": (0.34, 0, 0),
            "Cape1": (-0.62, 0, -0.02), "Cape2": (-0.34, 0, -0.04), "Cape3": (-0.22, 0, -0.02),
        }, {"Hips": (0, -0.045, 0)}),
        (13, {  # Passing R
            "Hips": (0.08, 0.0, 0), "Spine": (0.14, 0.0, 0), "Chest": (0.10, 0.0, 0), "Head": (-0.22, 0.0, 0),
            "Leg_L": (0.28, 0, 0), "Shin_L": (-1.12, 0, 0),
            "Leg_R": (0.06, 0, 0), "Shin_R": (-0.34, 0, 0),
            "Arm_L": (0.14, 0, -0.15), "Forearm_L": (0.56, 0, 0),
            "Arm_R": (-0.38, 0, 0.24), "Forearm_R": (0.32, 0, 0),
            "Cape1": (-0.56, 0, 0.02), "Cape2": (-0.36, 0, 0.0), "Cape3": (-0.20, 0, -0.02),
        }, {"Hips": (0, 0.015, 0)}),
        (15, {  # Up drive R
            "Hips": (0.07, 0.08, 0), "Spine": (0.13, -0.06, 0), "Chest": (0.09, -0.08, 0), "Head": (-0.20, 0.06, 0),
            "Leg_L": (0.60, 0, 0), "Shin_L": (-0.58, 0, 0),
            "Leg_R": (-0.44, 0, 0), "Shin_R": (-0.18, 0, 0),
            "Arm_L": (0.48, 0, -0.14), "Forearm_L": (0.64, 0, 0),
            "Arm_R": (-0.44, 0, 0.24), "Forearm_R": (0.34, 0, 0),
            "Cape1": (-0.48, 0, 0.04), "Cape2": (-0.30, 0, 0.03), "Cape3": (-0.22, 0, 0),
        }, {"Hips": (0, 0.055, 0)}),
        (17, {  # Loop closure
            "Hips": (0.08, 0.14, 0), "Spine": (0.14, -0.10, 0), "Chest": (0.10, -0.14, 0), "Head": (-0.22, 0.10, 0),
            "Leg_L": (0.72, 0, 0), "Shin_L": (-0.22, 0, 0),
            "Leg_R": (-0.64, 0, 0), "Shin_R": (-0.42, 0, 0),
            "Arm_L": (0.62, 0, -0.14), "Forearm_L": (0.68, 0, 0),
            "Arm_R": (-0.48, 0, 0.24), "Forearm_R": (0.34, 0, 0),
            "Cape1": (-0.52, 0, 0.04), "Cape2": (-0.28, 0, 0.03), "Cape3": (-0.16, 0, 0),
        }, {"Hips": (0, 0.01, 0)}),
    ])

    # 3. Jump
    make_action("Jump", [
        (1,  {"Hips": (0.06, 0, 0), "Leg_L": (0.50, 0, 0), "Shin_L": (-0.76, 0, 0), "Leg_R": (-0.26, 0, 0), "Shin_R": (-0.38, 0, 0),
              "Arm_L": (0.42, 0, -0.34), "Forearm_L": (0.35, 0, 0), "Arm_R": (0.28, 0, 0.34), "Forearm_R": (0.30, 0, 0),
              "Cape1": (-0.65, 0, 0), "Cape2": (-0.38, 0, 0), "Cape3": (-0.24, 0, 0)}, {"Hips": (0, 0.06, 0)}),
        (18, {"Hips": (-0.04, 0, 0), "Leg_L": (0.30, 0, 0), "Shin_L": (-0.48, 0, 0), "Leg_R": (-0.16, 0, 0), "Shin_R": (-0.24, 0, 0),
              "Arm_L": (0.24, 0, -0.44), "Arm_R": (0.18, 0, 0.44),
              "Cape1": (-0.82, 0, 0), "Cape2": (-0.48, 0, 0), "Cape3": (-0.28, 0, 0)}, {"Hips": (0, 0.04, 0)}),
    ])

    # 4. Dodge (clean forward tucked roll)
    make_action("Dodge", [
        (1,  {"Hips": (0.20, 0, 0), "Leg_L": (0.72, 0, 0), "Shin_L": (-1.10, 0, 0), "Leg_R": (0.72, 0, 0), "Shin_R": (-1.10, 0, 0),
              "Arm_L": (0.82, 0, -0.15), "Arm_R": (0.82, 0, 0.15), "Cape1": (-0.40, 0, 0)}, {"Hips": (0, -0.12, 0)}),
        (8,  {"Hips": (math.pi * 1.0, 0, 0), "Leg_L": (1.05, 0, 0), "Shin_L": (-1.35, 0, 0), "Leg_R": (1.05, 0, 0), "Shin_R": (-1.35, 0, 0),
              "Arm_L": (1.0, 0, 0), "Arm_R": (1.0, 0, 0), "Cape1": (-0.50, 0, 0)}, {"Hips": (0, -0.35, 0)}),
        (16, {"Hips": (math.pi * 1.98, 0, 0), "Leg_L": (0.20, 0, 0), "Shin_L": (-0.28, 0, 0), "Leg_R": (-0.18, 0, 0),
              "Cape1": (-0.28, 0, 0)}, {"Hips": (0, -0.02, 0)}),
    ])

    # 5. Slash1 (Clean upright torso twist around Y! Zero sideways fallover!)
    make_action("Slash1", [
        (1,  {
            "Hips": (0.06, -0.32, 0), "Spine": (0.08, -0.22, 0), "Chest": (0.06, -0.28, 0), "Head": (-0.10, 0.55, 0),
            "Leg_L": (0.26, 0, 0), "Shin_L": (-0.34, 0, 0), "Leg_R": (-0.34, 0, 0), "Shin_R": (-0.18, 0, 0),
            "Arm_R": (1.12, 0, 0.92), "Forearm_R": (0.36, 0, 0), "Arm_L": (-0.32, 0, -0.28), "Forearm_L": (0.38, 0, 0),
            "Cape1": (-0.36, 0, -0.25), "Cape2": (-0.20, 0, -0.14),
        }, {"Hips": (0, -0.04, 0)}),
        (5,  {
            "Hips": (0.12, 0.30, 0), "Spine": (0.12, 0.26, 0), "Chest": (0.08, 0.36, 0), "Head": (-0.14, -0.52, 0),
            "Leg_L": (-0.22, 0, 0), "Shin_L": (-0.18, 0, 0), "Leg_R": (0.48, 0, 0), "Shin_R": (-0.38, 0, 0),
            "Arm_R": (1.28, 0, -0.96), "Forearm_R": (0.14, 0, 0), "Arm_L": (-0.42, 0, -0.35), "Forearm_L": (0.35, 0, 0),
            "Cape1": (-0.58, 0, 0.38), "Cape2": (-0.36, 0, 0.26), "Cape3": (-0.22, 0, 0.16),
        }, {"Hips": (0, -0.06, 0)}),
        (10, {
            "Hips": (0.08, 0.34, 0), "Spine": (0.08, 0.28, 0), "Chest": (0.06, 0.38, 0), "Head": (-0.12, -0.56, 0),
            "Arm_R": (1.18, 0, -1.04), "Forearm_R": (0.18, 0, 0), "Arm_L": (-0.36, 0, -0.32),
            "Cape1": (-0.46, 0, 0.42), "Cape2": (-0.38, 0, 0.30),
        }, {"Hips": (0, -0.04, 0)}),
        (15, idle_base, {"Hips": (0, 0, 0)}),
    ])

    # 6. Slash2 (Reverse horizontal whip)
    make_action("Slash2", [
        (1,  {
            "Hips": (0.06, 0.32, 0), "Spine": (0.08, 0.22, 0), "Chest": (0.06, 0.28, 0), "Head": (-0.10, -0.52, 0),
            "Leg_L": (-0.30, 0, 0), "Leg_R": (0.38, 0, 0), "Shin_R": (-0.28, 0, 0),
            "Arm_R": (1.22, 0, -0.96), "Forearm_R": (0.28, 0, 0), "Arm_L": (0.26, 0, -0.26),
            "Cape1": (-0.38, 0, 0.26), "Cape2": (-0.24, 0, 0.16),
        }, {"Hips": (0, -0.04, 0)}),
        (5,  {
            "Hips": (0.12, -0.30, 0), "Spine": (0.12, -0.26, 0), "Chest": (0.08, -0.36, 0), "Head": (-0.14, 0.54, 0),
            "Leg_L": (0.48, 0, 0), "Shin_L": (-0.38, 0, 0), "Leg_R": (-0.22, 0, 0),
            "Arm_R": (1.20, 0, 1.04), "Forearm_R": (0.14, 0, 0), "Arm_L": (-0.42, 0, -0.35),
            "Cape1": (-0.58, 0, -0.38), "Cape2": (-0.36, 0, -0.26), "Cape3": (-0.22, 0, -0.16),
        }, {"Hips": (0, -0.06, 0)}),
        (10, {
            "Hips": (0.08, -0.34, 0), "Spine": (0.08, -0.28, 0), "Chest": (0.06, -0.38, 0), "Head": (-0.12, 0.58, 0),
            "Arm_R": (1.12, 0, 1.12), "Forearm_R": (0.18, 0, 0), "Arm_L": (-0.34, 0, -0.32),
            "Cape1": (-0.46, 0, -0.42), "Cape2": (-0.38, 0, -0.30),
        }, {"Hips": (0, -0.04, 0)}),
        (15, idle_base, {"Hips": (0, 0, 0)}),
    ])

    # 7. Slash3 (Overhead cleave)
    make_action("Slash3", [
        (1,  {
            "Hips": (-0.08, 0, 0), "Spine": (-0.20, 0, 0), "Chest": (-0.16, 0, 0), "Head": (0.20, 0, 0),
            "Leg_L": (0.28, 0, 0), "Shin_L": (-0.36, 0, 0), "Leg_R": (-0.20, 0, 0),
            "Arm_R": (2.48, 0, 0.14), "Forearm_R": (0.22, 0, 0), "Arm_L": (1.12, 0, -0.28),
            "Cape1": (-0.24, 0, 0), "Cape2": (-0.14, 0, 0),
        }, {"Hips": (0, 0.05, 0)}),
        (7,  {
            "Hips": (0.16, 0, 0), "Spine": (0.28, 0, 0), "Chest": (0.20, 0, 0), "Head": (-0.30, 0, 0),
            "Leg_L": (-0.24, 0, 0), "Shin_L": (-0.22, 0, 0), "Leg_R": (0.58, 0, 0), "Shin_R": (-0.56, 0, 0),
            "Arm_R": (0.42, 0, -0.10), "Forearm_R": (0.10, 0, 0), "Arm_L": (-0.42, 0, -0.36),
            "Cape1": (-0.78, 0, 0), "Cape2": (-0.50, 0, 0), "Cape3": (-0.30, 0, 0),
        }, {"Hips": (0, -0.09, 0)}),
        (13, {
            "Hips": (0.12, 0, 0), "Spine": (0.22, 0, 0), "Chest": (0.16, 0, 0), "Head": (-0.24, 0, 0),
            "Leg_R": (0.46, 0, 0), "Shin_R": (-0.44, 0, 0),
            "Arm_R": (0.34, 0, -0.08), "Arm_L": (-0.32, 0, -0.30),
            "Cape1": (-0.58, 0, 0), "Cape2": (-0.48, 0, 0),
        }, {"Hips": (0, -0.07, 0)}),
        (20, idle_base, {"Hips": (0, 0, 0)}),
    ])

    # 8. CastDart (Left palm thrust forward!)
    make_action("CastDart", [
        (1,  {
            "Hips": (0.04, -0.22, 0), "Chest": (0.06, -0.18, 0), "Head": (-0.08, 0.34, 0),
            "Arm_L": (1.35, 0, -0.16), "Forearm_L": (0.54, 0, 0), "Arm_R": (-0.28, 0, 0.28),
            "Cape1": (-0.24, 0, -0.12),
        }, {"Hips": (0, -0.02, 0)}),
        (5,  {
            "Hips": (0.10, 0.22, 0), "Spine": (0.10, 0.16, 0), "Chest": (0.08, 0.20, 0), "Head": (-0.14, -0.38, 0),
            "Leg_L": (0.32, 0, 0), "Shin_L": (-0.24, 0, 0), "Leg_R": (-0.22, 0, 0),
            "Arm_L": (1.58, 0, 0.06), "Forearm_L": (0.05, 0, 0), "Arm_R": (-0.40, 0, 0.34),
            "Cape1": (-0.52, 0, 0.16), "Cape2": (-0.32, 0, 0.10),
        }, {"Hips": (0, -0.04, 0)}),
        (12, idle_base, {"Hips": (0, 0, 0)}),
    ])

    # 9. CastRune (Raise left arm skyward -> slam down)
    make_action("CastRune", [
        (1,  {
            "Spine": (-0.14, -0.08, 0), "Chest": (-0.12, -0.10, 0), "Head": (0.16, 0, 0),
            "Arm_L": (2.35, 0, -0.22), "Forearm_L": (0.18, 0, 0), "Arm_R": (-0.26, 0, 0.30),
            "Cape1": (-0.34, 0, 0), "Cape2": (-0.22, 0, 0),
        }, {"Hips": (0, 0.02, 0)}),
        (10, {
            "Spine": (-0.22, -0.10, 0), "Chest": (-0.16, -0.12, 0), "Head": (0.20, 0, 0),
            "Arm_L": (2.56, 0, -0.16), "Forearm_L": (0.10, 0, 0), "Arm_R": (-0.34, 0, 0.36),
            "Cape1": (-0.58, 0, 0), "Cape2": (-0.34, 0, 0), "Cape3": (-0.20, 0, 0),
        }, {"Hips": (0, 0.05, 0)}),
        (16, {
            "Hips": (0.14, 0.12, 0), "Spine": (0.28, 0.08, 0), "Chest": (0.18, 0.10, 0), "Head": (-0.30, 0, 0),
            "Leg_L": (0.36, 0, 0), "Shin_L": (-0.36, 0, 0), "Leg_R": (-0.20, 0, 0),
            "Arm_L": (1.16, 0, -0.10), "Forearm_L": (0.18, 0, 0), "Arm_R": (-0.38, 0, 0.30),
            "Cape1": (-0.76, 0, 0), "Cape2": (-0.48, 0, 0), "Cape3": (-0.30, 0, 0),
        }, {"Hips": (0, -0.05, 0)}),
        (26, idle_base, {"Hips": (0, 0, 0)}),
    ])

    # 10. Death (22f — drop to knees and collapse cleanly ON TOP of ground, NEVER underground!)
    make_action("Death", [
        (1,  idle_base, {"Hips": (0, 0, 0)}),
        (8,  {
            "Hips": (0.12, 0, 0), "Spine": (0.20, 0, 0), "Chest": (0.14, 0, 0), "Head": (0.18, 0, 0),
            "Leg_L": (0.62, 0, 0), "Shin_L": (-1.32, 0, 0),
            "Leg_R": (0.62, 0, 0), "Shin_R": (-1.32, 0, 0),
            "Arm_L": (0.35, 0, -0.32), "Forearm_L": (0.35, 0, 0),
            "Arm_R": (0.25, 0, 0.35), "Forearm_R": (0.25, 0, 0),
            "Cape1": (-0.32, 0, 0), "Cape2": (-0.22, 0, 0),
        }, {"Hips": (0, -0.38, 0)}),
        (16, {
            "Hips": (-math.pi * 0.44, 0.0, 0.14), "Spine": (0.08, 0, 0), "Chest": (0.04, 0, 0), "Head": (-0.12, 0.28, 0),
            "Leg_L": (0.18, 0, -0.10), "Shin_L": (-0.25, 0, 0),
            "Leg_R": (0.08, 0, 0.12), "Shin_R": (-0.14, 0, 0),
            "Arm_L": (0.18, 0, -0.82), "Forearm_L": (0.24, 0, 0),
            "Arm_R": (0.12, 0, 0.90), "Forearm_R": (0.18, 0, 0),
            "Cape1": (0.05, 0, 0), "Cape2": (0.04, 0, 0), "Cape3": (0.02, 0, 0),
        }, {"Hips": (0, -0.78, 0)}),
        (22, {
            "Hips": (-math.pi * 0.48, 0.0, 0.16), "Spine": (0.04, 0, 0), "Chest": (0.02, 0, 0), "Head": (-0.08, 0.34, 0),
            "Leg_L": (0.12, 0, -0.12), "Shin_L": (-0.18, 0, 0),
            "Leg_R": (0.06, 0, 0.14), "Shin_R": (-0.10, 0, 0),
            "Arm_L": (0.14, 0, -0.92), "Forearm_L": (0.22, 0, 0),
            "Arm_R": (0.08, 0, 0.98), "Forearm_R": (0.16, 0, 0),
            "Cape1": (0.06, 0, 0), "Cape2": (0.02, 0, 0), "Cape3": (0.0, 0, 0),
        }, {"Hips": (0, -0.80, 0)}),
    ])

    arm_obj.animation_data.action = bpy.data.actions["Idle"]
    bpy.ops.object.mode_set(mode="OBJECT")


def main():
    clear_scene()
    textures = build_textures()
    arm_obj = build_armature()
    build_character_meshes(arm_obj, textures)
    build_animations(arm_obj)

    bpy.ops.wm.save_as_mainfile(filepath=BLEND_PATH)
    print(f"BLEND_SAVED: {BLEND_PATH}")

    bpy.ops.export_scene.gltf(
        filepath=GLB_PATH,
        export_format="GLB",
        export_yup=True,
        export_apply=False,
        export_animations=True,
        export_animation_mode="ACTIONS",
        export_nla_strips=False,
    )
    print(f"GLB_SAVED: {GLB_PATH}")


if __name__ == "__main__":
    main()
