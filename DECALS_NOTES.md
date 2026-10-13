# Mesh decal first pass

The installation test page uses both supplied sets through `src/mesh-decals.ts`.

- **Ground103**: two worn-soil patches near the cabin approach. A subdivided mesh samples the same terrain heightfield as the visible ground and Havok collider, offset upward by 12 mm. Color alpha receives a soft irregular mask because this set has no opacity map. Relief uses 15 mm parallax and restrained normal strength.
- **decals_0008**: temporarily disabled; no facade stamps are created and their textures are not loaded. The projection code and source assets are retained for later use. Enable `CABIN_WEATHERING_ENABLED` in `src/mesh-decals.ts` to restore the two stamps with feathered opacity, 1 mm parallax and restrained normals.

Both use OpenGL normal maps, color in sRGB, and AO/roughness packed into ORM with zero metalness. Packed color/ORM textures are prepared from the supplied images in browser memory; the source files are unchanged. Explicit tangent frames support Lite's normal maps and material-plugin parallax. Each set shares one PBR material across its stamps.

Decals have no Havok bodies and are not pickable. Wall stamps follow the cabin render transform without entering its child collision hierarchy. Changing the cabin transform rebuilds the decal projections and ground patches using its closed door plane, so opening the door does not move the approach patches.

This first pass uses alpha-blended mesh overlays, small geometric offsets and bounded projection rays. It does not add a full-screen/deferred decal pipeline. Later optimization can pack texture atlases, reduce projection subdivisions, instance compatible stamps or move ground stamps into the terrain material.

Browser validation checks both decal types exist, rejects WGSL/pipeline warnings, verifies visible rendering, exercises cabin rotation, and confirms the flat yard collider remains unchanged.
