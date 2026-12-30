# goataLABS

Upload a video of someone walking, in any direction: away from the camera, towards it, across the picture or at a slant. Every part of the walk gets a score from 1 to 10, the average decides the label, and you can download a slow-motion video that explains it.

Live at https://arthurv-1.github.io/goatalabs/

## Run it

From this folder:

    python -m http.server 8080

Then open http://localhost:8080. Opening `index.html` directly won't work, because browsers block modules from plain files.

It is a static site with no build step, so any static host can serve it. The video is processed in the browser and never uploaded. The first visit downloads about 46 MB of tracking models from Google and jsDelivr, then keeps them in the browser. Making the breakdown video also loads a small MP4 library (mp4-muxer) from jsDelivr. The video is read with Mediabunny (MPL-2.0), from jsDelivr as well.

## Where things are

- `js/score.js`: the traits, how much each one counts (`weight`), the cutoffs (`LIMITS`), where GOATA and WOATA start on the 1 to 10 scale (`BANDS`), and the wording and sources. Start here to tune what counts as GOATA.
- `js/words.js`: shared wording, including the certified labels (`LABEL`) and every error message
- `js/app.js`: choosing a video, the waiting screen, moving between screens
- `js/player.js`: the video player, zooming to the picked part, and fixing a line
- `js/report.js`: the overall score, the clickable row for each part and the scoring table
- `js/guides.js`: which line to draw on the video for each part, used by the player, the video and the picture
- `js/spectrum.js`: the only colours on the site. Bars run from 1 (left) to 10 (right), aquamarine in the middle and fading through soft red at both ends (`RARE`). Numbers and lines go from soft red to soft green (`RATING`)
- `js/card.js`: the "Save a picture" image
- `js/movie.js`: the breakdown video: which moments to pause at, the slow motion and the closing card
- `js/callout.js`: the thin lines, filled areas and caption text shared by the video, the picture and the start page
- `js/cutout.js`: cuts out the legs and shoes, so what is drawn on the floor runs behind them
- `js/hero.js`, `js/headline.js` and `js/reveal.js`: the trail of light on the start page, the headline that switches between GOATA and WOATA, and fading sections in on scroll
- `js/man.js` and `model/man.bin`: the hologram man, drawn live so he stays sharp at any zoom. The file holds his body and both walks
- `stamp.py`: **run `python stamp.py` before every upload.** It makes sure nobody gets a new page with old files
- `js/front.js`: the man beside the headline. His walk follows the word (GOATA or WOATA), and scrolling moves the camera behind him to his feet
- `js/demo.js`: the example on the start page
- `js/pictures.js`: the "What gets scored" and "Film it like this" pictures. `READINGS` there are measured on the man himself, so change them if his walk changes
- `blender/man.py`: builds the man and both walks in Blender (`WALKS` holds how GOATA and WOATA differ). `blender/video.py` makes the side-by-side video. To update the site's copy: `blender -b --factory-startup --python blender/man.py -- <folder> web`, then copy `man.bin` into `model/`. The body is MakeHuman's, free to use (CC0)
- `js/models.js`: downloads and stores the tracker
- `js/open.js`: opens the video and jumps to any moment of it. iPhones only read a picture after a video has been moved or played, and can hand over the old picture right after a jump, so both are taken care of here
- `SITE` in `js/words.js`: the address printed on saved pictures and videos. If the site moves, the address follows by itself, but the link preview tags at the top of `index.html` have to be changed by hand. `assets/share.jpg` is the preview picture
- `js/frames.js`: hands out the pictures of a clip. It unpacks the file straight through, because jumping from picture to picture takes a phone seconds each time in a 4K clip. If that isn't possible it jumps after all. Put `?speed` behind the site's address to see how long every part took
- `js/stills.js`: hands out the exact picture that was measured whenever the clip stands still, because a phone can show an older one for seconds after a jump
- `js/pose.js`: reads the video and follows one person. 30 pictures a second are enough, also for a clip with 60
- `js/refill.js`: when the head goes out of the picture the tracker loses the legs, so this pastes the last whole view above the picture and looks again
- `js/legs.js`: removes glitches, fills gaps, smooths
- `js/path.js`: the direction finder. Works out which way the body points, keeps left and right apart, finds every landing, and from where the feet land works out the walking direction and how far the camera looks down
- `js/foot.js`: outlines each foot
- `js/shoe.js`: learns the size of the person's shoe (or bare foot), then turns a 3D shoe until it covers the outline, which gives the foot's angle on the ground
- `js/air.js`: hangs the same 3D shoe in the air, which gives the heel flick
- `js/cover.js`: finds captions, buttons and black bars on top of the video, so nothing is measured on them
- `js/button.js`: finds a play button that is on screen for a moment, as in a screen recording
- `js/gait.js`: splits steps into parts

## How the 1 to 10 scale works

- The label comes from the overall score: 6.5 and up is certified GOATA, 5.5 to 6.4 leans GOATA, 4.5 to 5.4 leans WOATA, below 4.5 is certified WOATA.
- The scale flattens towards both ends, so nothing reaches 10 or 1. Perfectly straight feet score 8.2.
- The overall score is a weighted average: foot direction and heel flick count 4 times, knee direction twice, chest over foot once.
- Every clear step counts. How far the steps disagree, and how many there are, says how sure the middle one is (`off` in `summarise`). The score is the average over everything the true value could then be, so steps that disagree pull it towards 5.5. A foot seen on one step counts half. A part only says "Can't tell" when nothing was seen or the steps are hopelessly far apart (`LOST`).
- A part that couldn't be seen counts as 5.5 at half its weight, so two good parts can't make a strong score alone.
- There is no score without foot direction or heel flick, and a certified GOATA needs both. Without one of them the score stops at 6.4.

## How the walking direction works

1. The hips and shoulders in 3D give a rough idea of which way the body points. Where it turns quickly the clip is cut, and every stretch is measured by itself.
2. The line from one planted foot to the next, averaged over a left and a right step, is the walk itself. A step is about one and a half shins long, so how far it goes sideways and up in the picture gives both the direction and the camera's angle. Slow walkers take shorter steps, which looks just like a lower camera, so the pace and how far the 3D body seems to lean count too. All of this is done again around every step, so a path may bend.
3. A 3D shoe lies on that ground and is turned until it covers the outlined shoe. The angle between shoe and direction is the reading. A wide shoe seen from the front looks like one that is turned out, so every plausible length and width is tried on all steps, and the ones that fit best count most. Pictures where the other foot swings past and melts into the outline are left out, and so are steps that fit much worse than the rest of the clip.
4. For the heel flick the same shoe hangs in the air, tipped toes down, and is turned, tipped and resized until it fits. That takes the slant of the walk and the height of the camera out of it.
5. Knee and chest only count what moves sideways across the path, stretched by how much of that the camera sees. Below `SEEN` in `js/score.js` they and the heel flick say "Can't tell".

## Where the scoring comes from

What counts as good follows [The GOATA Methodology slides](https://www.gomotionapp.com/canbyst/UserFiles/Image/QuickUpload/belleville-beast-dryland-foundations_086696.pdf). The slides give directions but no numbers for walking, and never use the word WOATA, so every cutoff is this site's own.

"Certified GOATA" and "Certified WOATA" are this site's own labels. GOATA is a registered US trademark of GOATA Holdings, LLC. This project isn't connected to them, and its labels aren't their certification.

## Known limits

- From the side only the feet can be scored, and one foot can be off by about 10° there. Quick turns are left out. The result says how much was scored.
- The picture can dip down to the legs for a second or two, as long as the hips stay in it. Below that nothing can be followed, and those seconds are left out. A clip that never shows enough of the body is turned away with a message that says what to pick instead.
- Hard shadows next to a shoe can still shift its angle by a few degrees.
- Foot direction was checked on 78 rendered walks of the Blender man, from every direction, walking and sped up, in trainers, boots, dress shoes, sandals and bare feet, with near and far cameras. The walking direction was usually 1° off and 10° at worst. One foot was usually 2 to 3° off (4° from the side) and 13° at worst, the average of both feet usually 2° off and 10° at worst. Most settings were tuned on these walks, so new clips can do a little worse: 16 of them were made last, and on their first run one foot was usually 3 to 4° off and a heel flick 6°.
- A phone held close that looks down steeply is harder. On 24 more walks like that, with the camera 11 to 46° down and many of them slow, the camera angle was usually 4° off and one foot usually 4°, but 21° at worst, and one foot in seven couldn't be read. One of them, seen from the front without a face, was taken for the back.
- Heel flick was usually 4° off from behind and 5° from the front in the same walks, and 15° at worst. Straight from the front, a heel that whips in 30° can read as 45°. No GOATA heel (up to 5° in) was read as WOATA (more than 20° in) or the other way round, but one heel at 33° read as 18°.
- Seen from the front, the sole is hidden behind the shoe, so the heel flick line is drawn through the middle of the shoe, at the angle of the sole.
- Long, wide trousers can hide the shoe as it lifts. Where the shoe or its sole can be outlined by itself, that is used instead, but the heel flick can still be well off there.
- A caption that comes and goes during the clip is only noticed while the camera moves.
- Two browsers can outline a shoe slightly differently, so the same video can move by a few tenths of a point between them.
- At most 480 frames are checked: about 16 seconds at 30 frames a second, longer for slowed-down clips.
- Foot angles move a few degrees from step to step, so trust the middle value over any single step.
- A small or low-quality picture makes every reading rougher.
- The breakdown video needs an up-to-date Chrome, Edge or Safari. It has no sound and is always upright (1080 by 1920).
- Knee direction was usually within 0.8% of leg length of the truth in the same walks, and 2.4% at worst. The tracker puts knees too far out, so that is taken off (`KNEE_OFF`).
- Chest over foot was usually within 0.6% and 1.6% at worst. It needs head and shoulders in the picture on at least 2 steps, from anywhere in the clip.
- These walks are drawn, not filmed. No filmed walk with a measured foot angle was available, so real clips were only checked by eye.
- Ankle collapse (the inside ankle bone dropping in) is left out. Tipping the man's foot in by 12° moved the outline of his ankle by about 1% of the shin, or 2 pixels. On real clips the same ankle moves by 6% to 9% from step to step, because of loose shoes and shadows.
- Hip level and foot spacing are left out, because one video can't show them well enough.
- Refreshing the page clears the result. Use "Save a picture" to keep it.

## Credits

TikTok Sans, used everywhere, is under the SIL Open Font License and stored in `assets/fonts/` with its licence. The file there is the variable font cut down to Latin letters.
