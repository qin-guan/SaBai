// e.g. "photo-20261202-143005.jpg", so photos sort by when they were taken.
export function photoFileName(date = new Date()) {
  const pad = (n: number) => String(n).padStart(2, "0");
  const day = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;
  const time = `${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
  return `photo-${day}-${time}.jpg`;
}

/** A photo that finished uploading: its new file id and the captured image. */
export type UploadedPhoto = { fileId: string; dataUrl: string };
