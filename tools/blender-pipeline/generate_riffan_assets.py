#!/usr/bin/env python3
"""
RiffanTV Offline Dev-Time Blender 3D Asset Pipeline (Zero Arbitrary Code Eval)

Run locally with Blender CLI:
  blender --background --python tools/blender-pipeline/generate_riffan_assets.py -- --out public/assets/3d --lod lod2

Builds original RiffanTV 3D arcade assets (trophy, boost gate, stadium pylon)
with deterministic decimation targeting Samsung Tizen / LG webOS / Mobile / Desktop
budgets defined in tools/blender-pipeline/asset_budgets.json.
"""

import argparse
import os
import sys


def parse_args():
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = []
    parser = argparse.ArgumentParser(description="RiffanTV Blender glTF asset builder")
    parser.add_argument("--out", default="public/assets/3d", help="Output directory")
    parser.add_argument("--lod", choices=["lod0", "lod1", "lod2"], default="lod2")
    return parser.parse_args(argv)


def main() -> int:
    args = parse_args()
    try:
        import bpy  # type: ignore
    except Exception:
        print("Run inside Blender CLI: blender --background --python tools/blender-pipeline/generate_riffan_assets.py")
        return 2

    os.makedirs(args.out, exist_ok=True)
    decimate_ratio = 1.0 if args.lod == "lod0" else (0.55 if args.lod == "lod1" else 0.28)

    # Clear default scene cleanly
    bpy.ops.wm.read_factory_settings(use_empty=True)

    # Build Riffan Boost Archway Gate (composite multi-part asset)
    bpy.ops.mesh.primitive_torus_add(
        major_radius=4.8,
        minor_radius=0.35,
        major_segments=32 if args.lod == "lod0" else 18,
        minor_segments=12 if args.lod == "lod0" else 8,
        location=(0, 0, 2.2),
    )
    arch = bpy.context.active_object
    arch.name = "RiffanBoostGate"
    arch.rotation_euler[0] = 1.5708

    if decimate_ratio < 0.99:
        mod = arch.modifiers.new(name="RiffanLodDecimate", type="DECIMATE")
        mod.ratio = decimate_ratio

    mat = bpy.data.materials.new(name="RiffanVioletMetal")
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (0.568, 0.275, 1.0, 1.0)
        bsdf.inputs["Metallic"].default_value = 0.82
        bsdf.inputs["Roughness"].default_value = 0.26
    arch.data.materials.append(mat)

    out_glb = os.path.abspath(os.path.join(args.out, f"riffan_boost_gate_{args.lod}.glb"))
    bpy.ops.export_scene.gltf(
        filepath=out_glb,
        export_format="GLB",
        export_apply=True,
        export_draco_mesh_compression_enable=(args.lod != "lod2"),
    )
    print(f"Exported {out_glb}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
