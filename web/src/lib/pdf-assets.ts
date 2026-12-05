// Where pdf.js's character maps, standard fonts, colour profiles and image
// decoders are served from. Shared by the build plugin (vite.config.ts) that
// copies them into the bundle and the PDF viewer that points pdf.js at them,
// so the two can never drift.
export const PDFJS_ASSETS_MOUNT = "/pdfjs-assets/";
