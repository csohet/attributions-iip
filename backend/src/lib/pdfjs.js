// pdfjs-dist 6 attend Promise.withResolvers, absent de Node 20 (image du serveur).
export async function chargerPdfjs() {
  if (typeof Promise.withResolvers !== 'function') {
    Promise.withResolvers = function () {
      let resolve, reject;
      const promise = new this((ok, ko) => { resolve = ok; reject = ko; });
      return { promise, resolve, reject };
    };
  }
  return import('pdfjs-dist/legacy/build/pdf.mjs');
}
