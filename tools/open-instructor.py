"""Build the editable Prime50 Blender file from an exported instructor GLB.

blender --background --factory-startup --python-exit-code 1 \
    --python tools/open-instructor.py -- input.glb output.blend
"""

import sys
from pathlib import Path

import bpy
from mathutils import Vector


def arguments():
    flags = sys.argv[: sys.argv.index("--")] if "--" in sys.argv else sys.argv
    if not bpy.app.background or "--factory-startup" not in flags or bpy.data.filepath:
        raise RuntimeError("Run in a new background Blender process with --factory-startup.")
    if bpy.app.version < (4, 3, 0):
        raise RuntimeError("Use Blender 4.3 or later.")
    paths = sys.argv[len(flags) + 1 :]
    if len(paths) != 2:
        raise ValueError("Supply the input GLB and output .blend paths after --.")
    source, output = (Path(p).resolve() for p in paths)
    if not source.is_file() or source.suffix.lower() != ".glb" or output.suffix.lower() != ".blend":
        raise ValueError("Expected an existing .glb and an output path ending in .blend.")
    return source, output


def organize_actions(rig):
    # Blender may append the armature name to Action names. The imported NLA
    # track names already contain the IDs the app uses for animation lookup.
    animation = rig.animation_data
    actions = {}
    for track in animation.nla_tracks:
        strip = track.strips[0]
        action = strip.action
        action.name = strip.name = track.name
        action.use_fake_user = True
        action.use_cyclic = True
        track.mute = True
        actions[action.name] = action
    animation.action = actions["reverse-lunge"]
    return actions


def configure_view():
    # Keep clean silhouettes while previewing. Toggle overlays to see the rig.
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type == "VIEW_3D":
                space = area.spaces.active
                space.shading.type = "MATERIAL"
                space.overlay.show_overlays = False
                view = space.region_3d
                view.view_perspective = "ORTHO"
                view.view_location = (0, 0, 0.76)
                view.view_rotation = Vector((-1, -0.18, 0.10)).to_track_quat("Z", "Y")
                view.view_distance = 3.2
            elif area.type == "DOPESHEET_EDITOR" and screen.name in {"Layout", "Animation"}:
                area.spaces.active.mode = "ACTION"


def main():
    source, output = arguments()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = 60
    scene.render.fps_base = 1.0
    bpy.ops.import_scene.gltf(filepath=str(source), bone_heuristic="BLENDER")
    (rig,) = [obj for obj in scene.objects if obj.type == "ARMATURE"]
    actions = organize_actions(rig)
    scene.frame_start = 0
    scene.frame_end = round(rig.animation_data.action.frame_range[1])
    scene.frame_set(round(scene.frame_end * 0.25))

    # GLB uses an alpha mask for the optional costume. In Blender, use the
    # Outliner visibility controls instead so the user can preview it easily.
    bpy.ops.object.select_all(action="DESELECT")
    tank = scene.objects.get("Optional Tank")
    if tank:
        shader = tank.active_material.node_tree.nodes.get("Principled BSDF")
        opacity = shader.inputs["Alpha"]
        for link in list(opacity.links):
            tank.active_material.node_tree.links.remove(link)
        opacity.default_value = 1.0
        tank.hide_set(True)
        tank.hide_render = True
    rig.select_set(True)
    bpy.context.view_layer.objects.active = rig
    configure_view()
    bpy.ops.wm.save_as_mainfile(filepath=str(output), compress=True)
    print("Saved", len(actions), "Prime50 Actions to", output)


if __name__ == "__main__":
    main()
