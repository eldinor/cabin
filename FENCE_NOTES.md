# Cabin yard fence

The yard is 15 × 18 metres: X −15.5 to −0.5, Z −20 to −2. The single gate is on the north side, centred at X −5.76, aligned with the shed entrance. This leaves space for a future fireplace, small shed and props.

`src/fence.ts` uses the `style1_8set`, `style1_5set`, `style1_linker` and `style1_door_left` modules from `public/glb/wood_fence.glb`. Panels are approximately 1.13 m tall, posts 1.29 m, and the gate is 1.23 m wide × 1.56 m tall. Posts sit on the sampled terrain; panels tilt between adjacent posts and adjust their width slightly to close each span.

The original kit has color and metallic/roughness maps but no supplied normal maps. `npm run fence:assets` creates a reduced module-only GLB at `public/fence/wood_fence_modules.glb`, with 2K textures and subtle tangent-space normals inferred from color luminance. These normals suggest wood grain; they are not measured surface relief. Normal strength is 0.5. Separate PNG normal maps and a material manifest are saved in the same folder. The source GLB remains available.

Babylon Lite hierarchy instance pools reuse the module geometry and materials. Static Havok box colliders cover panels and posts. The gate has an animated box collider that follows its hinge throughout the rotation.

Use the survey's **Gate** button to inspect it. The gate uses the same **Press E** interaction as the shed door: aim at the leaf within 2 m of its plane and within a 120-degree total viewing cone. E toggles a 90-degree rotation around the upright hinge, using a 0.65-second smoothstep animation. Interaction raycasts reject intervening obstacles.

Validation covers upright gate rotation, closed-gate collision, open-gate passage, and the existing shed entrance behavior. Live-browser checks use Vite without a production build.

The app uses an 8.5 m/s jump launch speed with 22 m/s² gravity (about 1.64 m nominal rise), increased from 6 m/s. Browser validation also jumps the standing capsule over the north fence near a post and verifies landing inside the yard. Package defaults remain unchanged.
