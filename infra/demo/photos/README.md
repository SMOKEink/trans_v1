# Demo photos

`make demo` fills the marketplace with ~40 listings. Each listing gets 0 to 3 pictures. Until this folder
holds real photos, the demo uses **generated placeholder pictures** (colored shapes). When you add photos
here, the loader uses them instead, **in turn** (photo 1 for the first picture, photo 2 for the next, and so
on, starting again at the first when it runs out). Nothing else to configure.

## What to add
- About 30 photos of real used objects (a phone, a lamp, a bike, a chair, shoes, books...).
- Formats: `.jpg`, `.jpeg`, `.png`, `.webp` (other files are ignored, including this README).
- Size: any picture up to 5 MB each. Phone photos are fine: the real upload pipeline rotates them
  upright, resizes them to 1600 px at most, creates the 400 px thumbnail, converts to WebP and removes all
  metadata (GPS position, camera). Resize them yourselves to about 1200 px wide first to keep the folder
  small (about 6 MB in total is the goal, because the folder is committed to git).
- **No faces, no plates, no addresses, nothing personal or copyrighted** (take the photos yourselves).
- Names do not matter, but the order is alphabetical: `01-phone.jpg`, `02-lamp.jpg`...

## How to use them
1. Copy the photos into this folder.
2. Start from an empty database: `make fclean && make`, then `make demo`.

The folder is mounted read-only in the backend container, so no rebuild is needed after adding photos.
`make demo` only runs on an empty database (it refuses otherwise), so add photos before running it.
