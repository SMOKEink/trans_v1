# Files and profiles: file service, avatar, public profile — explained (Part 1, kbarkan)

> Short template (Part 1). Rebuild order: `docs/BUILD_GUIDE.md` → "F03".

## 1. Why this feature exists
The subject has a "file upload" module (several file types, validated on the client and the server, safe
storage) and a standard user management module (edit profile, avatar with a default, public profile). F03
builds both at once: `backend/src/lib/files.ts` is the ONE place where uploaded files are checked,
transformed and stored. Avatars use it now; listing photos (F05) and chat attachments (F09) plug into the
same module later, so the safety rules are written and tested only once.

## 2. The choices we made
- **Files on disk in a Docker volume, the database stores only the path** → a database full of images is
  slow to back up and to serve. nginx serves public files directly from the volume (fast, no Node
  involved). S3 is the production answer for several servers, but needs an account and a library: all file
  code is in `lib/files.ts`, so switching is a one-file change.
- **Real type from the first bytes ("magic bytes"), not from the name** → a file name and the `Content-Type`
  header are text typed by the sender: `virus.php` can be sent as `photo.jpg` with `image/jpeg`. A JPEG
  always starts with `FF D8 FF`, a PNG with `89 50 4E 47…`, a WebP with `RIFF….WEBP`, a PDF with `%PDF-`.
  We read these bytes ourselves (`detectFileType`, 15 lines): anything else → `415`. We chose to write it by
  hand because it is tiny and easy to explain (a library would hide the idea).
- **Every picture is re-encoded to WebP with sharp** → decoding and re-encoding keeps only the pixels. EXIF
  (GPS position of the seller's home!), embedded scripts and trailing junk disappear. A "fake" image that
  is not really decodable is refused at the same time. WebP is smaller than JPEG/PNG, and every modern
  browser reads it. `.rotate()` runs first, so phone photos stay upright after the orientation tag is gone.
- **`limitInputPixels` = 40 million** → an "image bomb" is a tiny file (a few bytes!) that declares
  100000 x 100000 pixels: decoding it would eat gigabytes of RAM. sharp reads the declared size from the
  header and refuses above our limit; we turn that into a clean `415`.
- **multer with memory storage, 1 file, 5 MB** (`lib/upload.ts`) → the picture must be inspected and
  re-encoded before anything touches the disk, so it stays in RAM (at most 5 MB x a few uploads). Streaming
  to a temp file would leave unchecked files on disk. nginx refuses > 6 MB before Node sees it; multer is the
  exact 5 MB limit (`413`). multer's own errors are mapped to our codes, so a weird upload is a 4xx, never a 500.
- **Random UUID file names** → the visitor's name never reaches the disk (no `../../`, no collisions, no
  guessing another user's file). The database stores `avatars/<uuid>.webp`; `publicFileUrl()` adds
  `/uploads/public/`.
- **Order: file first (no transaction), then a short DB write, delete the old file last** → a transaction
  must stay short (image work takes time and would hold a database connection). If the DB write fails,
  `keepFilesUnlessFails` deletes the new file: no orphan. If the file delete fails after the DB changed, we
  only log it (a leftover file is harmless, a row pointing to a missing file is a broken page).
- **Public vs private folders** → avatars and listing photos are public (`public/`, served by nginx).
  Chat attachments go to `private/` which nginx does not know: only `GET /api/attachments/:id` (F09) can
  send them, after a session and membership check.
- **Public profile = a whitelist mapping function** (`toPublicProfileDto`) → we list the fields we show
  (id, username, avatar, bio, member since, rating, listings). A new column in the database never leaks by
  accident. No email, no online status.
- **Old `/u/oldname` gives 404 after a rename; deleted and banned users give the same 404** → the profile
  of someone who left (or was banned) must not exist for the public, and "not found" does not say why.

## 3. How it works
Avatar upload, step by step:
1. `frontend/src/features/profile/AvatarEditor.tsx`: the user picks a file; the browser checks type and
   size (only for a quick message), shows a preview (`URL.createObjectURL`), and
   `frontend/src/lib/upload.ts` sends a `FormData` with `XMLHttpRequest` (only XHR reports upload progress).
2. nginx (`client_max_body_size 6m`) → Express → `modules/users/routes.ts`:
   `requireUser` → `uploadRateLimit` (30 / min / user) → `singleUpload('avatar')` (multer) → handler.
3. `modules/users/service.ts` → `setAvatar`: `processAvatar(buffer)` (magic bytes → sharp → write
   `public/avatars/<uuid>.webp`) → short `transaction` that swaps `avatarPath` → `deletePublicFile(old)`.
4. The answer is the `CurrentUserDto` with the new `avatarUrl` (`/uploads/public/avatars/<uuid>.webp`);
   the page puts it in the query cache, so the navbar avatar changes at once.
5. The browser asks `/uploads/public/avatars/...`: nginx answers from the volume.

Public profile: `GET /api/users/:username` → `validate(usernameParamsSchema)` (lower-cased, allowed
characters only) → `getPublicProfile` → 404 if missing / `deletedAt` / `bannedAt` → `toPublicProfileDto`.
`rating` and `listings` are placeholders (`{ average: null, count: 0 }`, `[]`): F16 and F05 fill them (comments
mark the place in `dto.ts`).

## 4. The rules that keep it safe and correct
- Strict Zod schemas on both sides (`shared/src/profile.ts`): unknown fields refused, at least one field.
- Username taken → `409 USERNAME_TAKEN`; two people choosing the same free name at the same time: the
  database unique constraint decides, the loser gets the same 409 (tested).
- Errors: `415 UNSUPPORTED_MEDIA_TYPE` (not an image / corrupt / image bomb), `413 PAYLOAD_TOO_LARGE`,
  `400 FILE_REQUIRED | UNEXPECTED_FILE | INVALID_UPLOAD`, `429` (upload rate limit), `401` for guests.
- Never overwrite (`flag: 'wx'`), never leave the uploads folder (`absolutePath` check), never throw when
  deleting.
- Tests: `backend/test/files.test.ts` (magic bytes table, EXIF gone, 256x256, image bomb, fake image, delete
  helpers, "DB failure deletes the file"), `backend/test/users.test.ts` (routes), `frontend/test/profile.test.tsx`,
  `e2e/profile.spec.ts`.

## 5. How to change it
- **Allow GIF avatars:** add the GIF signature (`47 49 46 38`) to `detectFileType` and to `requireImage` in
  `lib/files.ts`. sharp turns the first frame into a WebP (add `{ animated: true }` only if you want animation).
- **Change the avatar size:** the number `256` in `processAvatar`. Old avatars keep their size; new ones use the new one.
- **Change the size limit:** `LIMITS.uploadMaxBytes` in `shared/src/common.ts` (and `client_max_body_size` in nginx).
- **Add another file kind (e.g. a banner):** add a `processBanner` next to `processAvatar`, a folder name and one route.

## 6. Words to know
- **Magic bytes:** the first bytes of a file, which identify its real format.
- **EXIF:** hidden data inside photos (camera, date, GPS position).
- **Re-encoding:** decoding the picture and writing a brand new file from the pixels.
- **Image bomb:** a small file that declares a gigantic size to exhaust memory when decoded.
- **multipart/form-data:** the way browsers send files in a form; multer reads it.
- **Memory storage:** multer keeps the upload in RAM instead of a temporary file.
- **Volume:** a Docker folder that survives container restarts, shared by backend (writes) and nginx (reads).
- **Orphan file:** a file on disk that no database row points to.
