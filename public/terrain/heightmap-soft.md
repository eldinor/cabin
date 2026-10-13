# Soft terrain heightmap

`heightmap-soft.png` is a new imagegen edit of the original `100.png`. The original remains unchanged.

North is the top of the image. The map covers 200 × 200 metres. The central 100 × 100 metres is the intended playable area; the surrounding 50 metres on each side is landscape context.

Use luminance as elevation, with black low and white high. Suggested initial mapping: `heightMetres = luminance / 255 * 25`. This replaces the original 75 metre elevation span with a gentler 25 metre span. Do not normalize the image's darkest and brightest values back to the original 75 metre span.

The hill clusters, central valley, four approaches and southeast lake basin are retained approximately. The picture frame is removed. This is an AI-generated draft height field, not a surveyed elevation raster. Check slopes and collision traversal in the actual terrain before treating the roads as walkable. It does not claim 16-bit source precision.

Generation tool: built-in imagegen.

## Generation prompt

Edit the supplied heightmap into a much softer, traversable terrain heightmap for a 200 by 200 metre Babylon Lite first-person world. Input image is the edit target, north at the top. Preserve the overall geography: northwest, northeast and southwest hill clusters, central north-south valley and east-west road approaches, and ONE irregular southeast lake basin. Keep landmark positions and proportions approximately consistent. Remove the dark outer picture frame; height data must fill the entire square edge to edge. This must be a true top-down GRAYSCALE ELEVATION DATA map, not a shaded relief illustration: brightness means elevation only, black low and white high. NO directional lighting, cast shadows, ambient occlusion, specular, textures, outlines, labels, roads drawn as markings, legend or border. Replace sharp craggy ridges and tiny rocky details with broad rounded gently rolling hills and continuous soft gradients. Smooth the central settlement/road valley into a gently graded connected corridor extending to all four sides. Lake bottom is consistently darkest and nearly flat with gently rising rounded banks; no cliffs, no islands, no rivers. Reduce overall tonal contrast to roughly dark gray 35 through light gray 210 to lower relief; retain readable hills. Aim for pleasant walkable terrain and a suggested 25 metre total vertical range rather than the original 75 metres. Output one square clean grayscale heightmap PNG, preferably 1024 by 1024.
