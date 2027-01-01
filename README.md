# Ella Boo and the Lantern Isles

An original 3D dragon adventure for the browser. Ella Boo, a small coral dragon with leaf wings and a lantern tail, relights the lighthouses of the Lantern Isles and sets out to defeat Everitto, the Drowned Bell.

There are three open islands, two timed flying stages and a boss fight. All characters, levels, art and music are original and generated in code, so there are no image or sound files.

## Play

**[Play it in your browser](https://cmphelan.github.io/ella-boo-lantern-isles/)**, on a phone, tablet or computer. On a phone, turn it sideways for the best view.

## Run it locally

Open `index.html` in a browser, or serve the folder:

    npx http-server .

The page loads three.js r128 and two fonts from public CDNs, so it needs an internet connection.

## Controls

| Action | Touch | Keyboard and mouse | Gamepad |
| --- | --- | --- | --- |
| Move or steer | Drag on the left | WASD or arrows | Left stick |
| Look | Drag on the right | Mouse, or Q and E | Right stick |
| Jump, flap, glide | Wing button | Space | Bottom button |
| Breathe fire | Flame button | F or click | Left button or right trigger |
| Roll, or dive in the air | Roll button | Shift | Right button or right bumper |
| Pause | Pause button | Esc or P | Start |

Progress is saved in the browser that you play in.

## Files

- `index.html`: page, menus and styles
- `engine.js`: renderer, lighting, sky, sea, terrain and particles
- `models.js`: Ella Boo, Everitto, foes and props
- `audio.js`: music and sound effects
- `levels.js`: level layouts and story text
- `game.js`: input, movement, camera, combat and progression
