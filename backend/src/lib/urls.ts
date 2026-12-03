// Public files are served by nginx under /uploads/public/ (the DB stores only the relative path).
export function publicFileUrl(path: string | null | undefined): string | null {
  return path ? `/uploads/public/${path}` : null;
}
