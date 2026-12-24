# Son Nöbet city art: shared rules (every worker reads this first)

Goal: ground and buildings as good as the game's soldier: semi-realistic, worn, believable, a story in the detail. NOT low poly, NOT clean, NOT cartoon.
Setting: Demirkent, a ruined Turkish-looking city some months after the outbreak, moonlit night / dusk. Muted, cold-leaning palette; saturated colour belongs to gameplay
(light green = XP, turquoise = acid, red/orange = danger), so no bright green, turquoise, red or orange in the city. Zombies are dark toxic green: walls and ground must not be.

How it is seen: camera ~26 m away, 58° down, 40-65 screen pixels per metre. So what counts is 5 cm - 1 m detail: cracks, stains, joints, chips, edges, tone from slab to slab.
Finer detail must exist (close-ups) but not turn into noise. Big one-off features repeat visibly in a tiled surface: keep each tiled picture even over its area; no unique eye-catcher.

Files (all in scripts/city/, Python run with /home/user/game/.models/venv/bin/python, which has numpy, scipy, pillow and bpy 5.3.1):
- layers.json: the surfaces, their order, their size in metres, what the blue channel holds.
- tex.py: numpy tools (periodic noise, cells, cracks, normals, save, look). surfaces.py: asphalt and pavement are done as examples of the wanted quality and style of code.
- Pictures are 1024 px square, saved to .models/city/<name>_col.png and <name>_nrm.png by tex.save (it averages 2048 -> 1024).
  _col: sRGB base colour, no light painted in, except cavity dirt/occlusion. _nrm: red = normal x (right), green = normal y (DOWN the picture), 0.5 = flat; blue per layers.json.
- Tiled pictures must be seamless on all four edges.
- On walls the picture's down is the world's down; on the ground the picture's down is south (towards the camera), right is east.
- Average colours (sRGB) to aim at: asphalt 3d3e41, pavement 625e57, plaza 6a675f, dirt 4d4438, grass 474a33 (dry, olive, NOT vivid), rubble 5b564d, concrete 77726a, brick 6a4a3e, plaster 8f887b (neutral: the game tints it),
  panels 716d66, roof 3f3f42, tiles 6e6b64, parquet 54402f, inner 77756a (neutral, tinted), metal 63666a (neutral, tinted), sheet 66696c.
Code style: short, clear helper functions; comments only where the reason isn't obvious; English; no personal names, no model names. Don't commit, don't push, don't run git, don't touch files outside your own list. Don't install anything. Never call mcp__hearthbot__ tools.
Machine: 4 cores shared by several workers; keep each run under a minute or two. Look at every picture you make at full size with the Read tool, compare it honestly with a photo of the real thing in your mind, and iterate until it holds up. Report what is weak.
