# goataLABS

Upload a video of someone walking away from the camera. Every part of the walk gets a score from 1 to 10, the average decides the label, and you can download a slow-motion video that explains it.

Live at https://arthurv-1.github.io/goatalabs/

## Run it

From this folder:

    python -m http.server 8080

Then open http://localhost:8080. Opening `index.html` directly won't work, because browsers block modules from plain files.

It is a static site with no build step, so any static host can serve it. The video is processed in the browser and never uploaded. The first visit downloads about 46 MB of tracking models from Google and jsDelivr, then keeps them in the browser. Making the breakdown video also loads a small MP4 library (mp4-muxer) from jsDelivr.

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
- `js/callout.js`: the arrow, label and line drawing shared by the video, the picture and the start page
- `js/hero.js`, `js/headline.js` and `js/reveal.js`: the trail of light on the start page, the headline that switches between GOATA and WOATA, and fading sections in on scroll
- `js/man.js` and `model/man.bin`: the hologram man, drawn live so he stays sharp at any zoom. The file holds his body and both walks
- `stamp.py`: **run `python stamp.py` before every upload.** It makes sure nobody gets a new page with old files
- `js/front.js`: the man beside the headline. His walk follows the word (GOATA or WOATA), and scrolling moves the camera behind him to his feet
- `js/demo.js`: the example on the start page
- `js/pictures.js`: the "What gets scored" and "Film it like this" pictures. `READINGS` there are measured on the man himself, so change them if his walk changes
- `blender/man.py`: builds the man and both walks in Blender (`WALKS` holds how GOATA and WOATA differ). `blender/video.py` makes the side-by-side video. To update the site's copy: `blender -b --factory-startup --python blender/man.py -- <folder> web`, then copy `man.bin` into `model/`. The body is MakeHuman's, free to use (CC0)
- `js/models.js`: downloads and stores the tracker
- `js/pose.js`: reads the video and follows one person
- `js/refill.js`: when the head goes out of the picture the tracker loses the legs, so this pastes the last whole view above the picture and looks again
- `js/legs.js`: keeps left and right straight, removes glitches, smooths
- `js/facing.js`: works out which way the person faces, so only the parts where they walk away get scored
- `js/foot.js`: outlines each shoe, learns its size and fits it to every step to get its angle
- `js/gait.js`: finds landings and splits steps into parts

## How the 1 to 10 scale works

- 6.5 and up is GOATA, below 4.5 is WOATA, and 5.5 is the exact middle.
- The scale flattens towards both ends, so nothing reaches 10 or 1. Perfectly straight feet score 8.2.
- The overall score is a weighted average: foot direction and heel flick count 4 times, knee direction twice, chest over foot once.
- There is no label without a clear look at both feet, on at least 2 steps each.

## Where the scoring comes from

What counts as good follows [The GOATA Methodology slides](https://www.gomotionapp.com/canbyst/UserFiles/Image/QuickUpload/belleville-beast-dryland-foundations_086696.pdf). The slides give directions but no numbers for walking, and never use the word WOATA, so every cutoff is this site's own.

"Certified GOATA" and "Certified WOATA" are this site's own labels. GOATA is a registered US trademark of GOATA Holdings, LLC. This project isn't connected to them, and its labels aren't their certification.

## Known limits

- Only views from behind. Clips from the front or side are turned away, and turns inside a clip are skipped. The result says how much was scored.
- The picture can dip down to the legs for a second or two, as long as the hips stay in it. Below that nothing can be followed, and those seconds are left out. A clip that never shows enough of the body is turned away with a message that says what to pick instead.
- Hard shadows next to a shoe can still shift its angle by a few degrees.
- Foot direction was checked on the Blender man, whose angles are known. Straight feet read as 0° to 1°, feet about 12° out as 6° to 9°, and feet 25° out as 22° to 26° on a straight walk, 18° to 19° when he turns around in the middle, and 14° to 15° with a full spin. So turned-out feet come out a little too good, never too bad. When the feet cross behind each other there is no label.
- Two browsers can outline a shoe slightly differently, so the same video can move by a few tenths of a point between them.
- At most 480 frames are checked: about 16 seconds at 30 frames a second, longer for slowed-down clips.
- Foot angles move a few degrees from step to step, so trust the middle value over any single step.
- A small or low-quality picture makes every reading rougher. If it isn't clear which way the person is walking, foot direction says "Can't tell".
- The breakdown video needs an up-to-date Chrome, Edge or Safari. It has no sound and is always upright (1080 by 1920).
- Knee direction was checked on the Blender man with his knees caving in and bowing out by known amounts, walking straight, turning around and spinning. Every reading was within 1% of leg length of the truth. The tracker puts knees 0.9% too far out, so that is taken off (`KNEE_OFF`).
- Ankle collapse (the inside ankle bone dropping in) is left out. Tipping the man's foot in by 12° moved the outline of his ankle by about 1% of the shin, or 2 pixels. On real clips the same ankle moves by 6% to 9% from step to step, because of loose shoes and shadows.
- Hip level and foot spacing are left out, because one video from behind can't show them well enough.
- Refreshing the page clears the result. Use "Save a picture" to keep it.

## Credits

Funnel Display and Funnel Sans (the site) and TikTok Sans (labels in the breakdown video) are under the SIL Open Font License and stored in `assets/fonts/`.
