// The text of the downloaded file: one code per line.
export function backupCodesText(codes: string[], header: string): string {
  return `${header}\n\n${codes.join('\n')}\n`;
}

// "Download": the file is built in the browser (a Blob) and never goes through the server.
// The temporary URL is released a little after the click: Firefox starts reading the Blob
// asynchronously, so revoking it at once can cancel the download.
export function downloadBackupCodes(codes: string[], header: string) {
  const blob = new Blob([backupCodesText(codes, header)], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'jotia-backup-codes.txt';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return blob;
}

// Returns true when the text reached the clipboard (it can be refused by the browser).
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
