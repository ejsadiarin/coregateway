// Attachments: the images, videos and files (PDFs, Word and Excel files and
// the like) a plain note carries (coreban ADR-0004). The phone prepares
// each when it is picked (images re-encoded to WebP, a poster frame taken
// from each video, a file kept as it is); the Outbox queue
// then asks coreban for upload links, uploads straight to the bucket, and
// posts the note naming the uploads (lib/outbox-files.ts).

// coreban's limits, in bytes, and how many attachments one note holds.
export const MAX_IMAGE_BYTES = 5 << 20;
export const MAX_VIDEO_BYTES = 25 << 20;
export const MAX_FILE_BYTES = 25 << 20;
// An admin's limit for any of the three, and for a journal's attachments
// (coregateway#258).
export const MAX_ADMIN_BYTES = 100 << 20;
// The longest name a file keeps.
export const MAX_FILE_NAME = 255;
export const MAX_POSTER_BYTES = 1 << 20;
export const MAX_ATTACHMENTS = 10;

// The files a note takes beyond images and videos, by extension, as the
// content type coreban is told. Nothing a browser would run (HTML, SVG) is
// among them.
const fileExtensions: Record<string, string> = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  odt: "application/vnd.oasis.opendocument.text",
  ods: "application/vnd.oasis.opendocument.spreadsheet",
  odp: "application/vnd.oasis.opendocument.presentation",
  rtf: "application/rtf",
  txt: "text/plain",
  csv: "text/csv",
  md: "text/markdown",
  zip: "application/zip",
};
const fileTypes = new Set(Object.values(fileExtensions));
// Other names browsers give the same files.
const fileAliases: Record<string, string> = {
  "text/rtf": "application/rtf",
  "application/x-zip-compressed": "application/zip",
  "text/x-markdown": "text/markdown",
  "application/csv": "text/csv",
};

// The photos and videos a note takes, for the picker's Photos and videos.
export const ATTACH_MEDIA_ACCEPT = "image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime";

// What the picker offers.
export const ATTACH_ACCEPT = [
  ATTACH_MEDIA_ACCEPT,
  ...Object.keys(fileExtensions).map((ext) => `.${ext}`),
  ...fileTypes,
].join(",");

// The longest side a re-encoded image keeps, and a poster's.
export const MAX_IMAGE_EDGE = 2048;
const POSTER_EDGE = 640;
const WEBP_QUALITY = 0.85;

export type AttachmentKind = "image" | "video" | "file";

// Attachment mirrors an attachment as coreban shows it in a note. url and
// poster_url are signed links that work for an hour; they are absent on an
// admin's read of someone else's Feed.
export interface Attachment {
  id: string;
  kind: AttachmentKind;
  content_type: string;
  size: number;
  width?: number;
  height?: number;
  // What Download saves the file as: a file's own name, or one the Feed
  // gives an image or video.
  filename: string;
  url?: string;
  poster_url?: string;
}

// What to do with a picked file before uploading it.
export type Plan =
  | { action: "encode" }
  | { action: "keep"; kind: AttachmentKind; contentType: string }
  | { action: "refuse"; reason: string };

const videoTypes: Record<string, string> = {
  "video/mp4": "video/mp4",
  "video/webm": "video/webm",
  "video/quicktime": "video/quicktime",
};
const videoExtensions: Record<string, string> = { mp4: "video/mp4", m4v: "video/mp4", webm: "video/webm", mov: "video/quicktime" };
const encodable = new Set(["image/jpeg", "image/png", "image/webp"]);

const extension = (name: string) => name.split(".").pop()?.toLowerCase() ?? "";

// overSize is why a file of kind is too large to attach, or null.
function overSize(kind: AttachmentKind, size: number, admin: boolean): string | null {
  const most = admin
    ? MAX_ADMIN_BYTES
    : { image: MAX_IMAGE_BYTES, video: MAX_VIDEO_BYTES, file: MAX_FILE_BYTES }[kind];
  const what = { image: "A GIF", video: "A video", file: "A file" }[kind];
  return size > most ? `${what} may be at most ${most >> 20} MB.` : null;
}

// planFile decides what happens to a picked file: JPEG, PNG and WebP are
// re-encoded to WebP (which also drops their location data), a GIF is kept
// as it is so it stays animated, and a video or a document goes up as it
// is. HEIC and anything else is refused, as is a file over its limit, which
// is higher for an admin.
export function planFile(f: { type: string; size: number; name: string }, admin = false): Plan {
  const ext = extension(f.name);
  const type = f.type.toLowerCase();
  if (f.size <= 0) return { action: "refuse", reason: `${f.name || "This file"} is empty.` };
  if (type === "image/heic" || type === "image/heif" || ext === "heic" || ext === "heif") {
    return {
      action: "refuse",
      reason: "HEIC photos aren't supported. Set the camera to Most Compatible (JPEG), or share a screenshot instead.",
    };
  }
  if (encodable.has(type)) return { action: "encode" };
  if (type === "image/gif") {
    const reason = overSize("image", f.size, admin);
    return reason
      ? { action: "refuse", reason }
      : { action: "keep", kind: "image", contentType: "image/gif" };
  }
  const video = videoTypes[type] ?? (type === "" ? videoExtensions[ext] : undefined);
  if (video) {
    const reason = overSize("video", f.size, admin);
    return reason
      ? { action: "refuse", reason }
      : { action: "keep", kind: "video", contentType: video };
  }
  const doc = fileType(type, ext);
  if (doc) {
    const reason = overSize("file", f.size, admin);
    if (reason) return { action: "refuse", reason };
    if (!fileNameOk(f.name)) return { action: "refuse", reason: "This file's name is too long; rename it to attach it." };
    return { action: "keep", kind: "file", contentType: doc };
  }
  return {
    action: "refuse",
    reason: "Only images, videos and documents (PDF, Word, Excel, PowerPoint, text, CSV, ZIP) can be attached.",
  };
}

// fileType is the content type a document goes up as: the one the browser
// says when coreban takes it, else the one its extension says (a browser
// often says nothing, or application/octet-stream, for a CSV or Markdown).
function fileType(type: string, ext: string): string | undefined {
  const t = fileAliases[type] ?? type;
  const byExt = fileExtensions[ext];
  // Some browsers call a CSV or Markdown file text/plain.
  if (t === "text/plain" && byExt?.startsWith("text/")) return byExt;
  return fileTypes.has(t) ? t : byExt;
}

// fileNameOk says whether coreban keeps a name: not blank, and at most
// MAX_FILE_NAME characters.
const fileNameOk = (name: string) => name.trim() !== "" && [...name].length <= MAX_FILE_NAME;

// isMedia says whether an attachment shows as a picture (an image, or a
// video's poster) rather than as a file to download.
export const isMedia = (a: { kind: AttachmentKind }) => a.kind !== "file";

// isPdf says whether an attachment opens in the app's PDF viewer.
export const isPdf = (a: { kind: AttachmentKind; content_type: string }) =>
  a.kind === "file" && a.content_type === "application/pdf";

// fileSize says how big a file is, as a person reads it.
export function fileSize(bytes: number): string {
  if (bytes >= 1 << 20) return `${(bytes / (1 << 20)).toFixed(1)} MB`;
  if (bytes >= 1 << 10) return `${Math.round(bytes / (1 << 10))} KB`;
  return `${bytes} B`;
}

// checkEncodedImage refuses a re-encoded image coreban won't take: one the
// browser couldn't make WebP (it hands back PNG), or one still over 5 MB.
export function checkEncodedImage(b: { type: string; size: number }): string | null {
  if (b.type !== "image/webp") return "This browser can't convert images to WebP; try another browser.";
  if (b.size > MAX_IMAGE_BYTES) return "This image is still over 5 MB once compressed.";
  return null;
}

// checkPoster says whether a taken poster frame can go up with its video.
export const checkPoster = (b: { type: string; size: number }) =>
  b.type === "image/webp" && b.size <= MAX_POSTER_BYTES;

// fitWithin scales width × height down so the longer side is at most max.
export function fitWithin(width: number, height: number, max: number) {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

// roomFor says how many more picked files fit on a note already holding
// count, and how many are left out.
export function roomFor(count: number, picked: number) {
  const take = Math.max(0, Math.min(picked, MAX_ATTACHMENTS - count));
  return { take, dropped: picked - take };
}

// --- In the browser ---------------------------------------------------

function canvasBlob(source: CanvasImageSource, width: number, height: number): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return Promise.reject(new Error("This browser can't prepare images."));
  ctx.drawImage(source, 0, 0, width, height);
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Couldn't prepare this image."))), "image/webp", WEBP_QUALITY),
  );
}

// A file ready to upload: its bytes, what coreban is told about it, and a
// poster for a video when one could be taken.
export interface Prepared {
  kind: AttachmentKind;
  blob: Blob;
  contentType: string;
  width?: number;
  height?: number;
  poster?: Blob;
}

// encodeImage re-encodes an image to WebP at most MAX_IMAGE_EDGE on its
// longer side, upright as the camera meant it.
async function encodeImage(file: File): Promise<Prepared> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error(`Couldn't read ${file.name || "this image"}.`);
  }
  const size = fitWithin(bitmap.width, bitmap.height, MAX_IMAGE_EDGE);
  const blob = await canvasBlob(bitmap, size.width, size.height);
  bitmap.close();
  const refused = checkEncodedImage(blob);
  if (refused) throw new Error(refused);
  return { kind: "image", blob, contentType: "image/webp", ...size };
}

async function imageSize(file: File): Promise<{ width?: number; height?: number }> {
  try {
    const bitmap = await createImageBitmap(file);
    const size = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
    return size;
  } catch {
    return {};
  }
}

// videoPoster takes a frame from early in a video as its poster, with the
// video's size. A video this browser can't decode goes up without one.
function videoPoster(file: File): Promise<{ poster?: Blob; width?: number; height?: number }> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    let settled = false;
    const done = (r: { poster?: Blob; width?: number; height?: number }) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      URL.revokeObjectURL(url);
      video.removeAttribute("src");
      video.load();
      resolve(r);
    };
    const timer = setTimeout(() => done({}), 8000);
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    video.onerror = () => done({});
    video.onloadedmetadata = () => {
      video.currentTime = Math.min(0.5, (video.duration || 0) / 2);
    };
    video.onseeked = async () => {
      const width = video.videoWidth || undefined;
      const height = video.videoHeight || undefined;
      if (!width || !height) return done({});
      try {
        const size = fitWithin(width, height, POSTER_EDGE);
        const poster = await canvasBlob(video, size.width, size.height);
        done({ poster: checkPoster(poster) ? poster : undefined, width, height });
      } catch {
        done({ width, height });
      }
    };
    video.src = url;
  });
}

// prepare turns a picked file into what is uploaded, or throws why not.
export async function prepare(file: File, admin = false): Promise<Prepared> {
  const plan = planFile(file, admin);
  if (plan.action === "refuse") throw new Error(plan.reason);
  if (plan.action === "encode") return encodeImage(file);
  if (plan.kind === "file") return { kind: "file", blob: file, contentType: plan.contentType };
  if (plan.kind === "image") return { kind: "image", blob: file, contentType: plan.contentType, ...(await imageSize(file)) };
  return { kind: "video", blob: file, contentType: plan.contentType, ...(await videoPoster(file)) };
}

// download saves an attachment under its filename. It fetches the file
// itself, since not every S3-compatible store honours a "save as" link,
// and throws when it can't.
export async function download(a: Attachment): Promise<void> {
  if (!a.url) return;
  const res = await fetch(a.url);
  if (!res.ok) throw new Error(`Couldn't download this (error ${res.status})`);
  const href = URL.createObjectURL(await res.blob());
  const link = document.createElement("a");
  link.href = href;
  link.download = a.filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(href), 10_000);
}
