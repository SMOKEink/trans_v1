/** One zellige photograph, in several widths (see scripts/zellige/build-photos.mjs). */
export interface ZelligeSource {
  /** Middle-size file, used when the browser ignores srcset. */
  src: string;
  /** "file 640w, file 1280w, …" for the browser to pick the right size. */
  srcSet: string;
  /** Width / height of the cropped photo. */
  ratio: number;
}
