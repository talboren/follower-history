/** Files that Wrangler bundles: text, compiled WebAssembly and bytes. */
declare module "*.sql" {
  const text: string;
  export default text;
}
declare module "*.wasm" {
  const module: WebAssembly.Module;
  export default module;
}
declare module "*.woff2" {
  const bytes: ArrayBuffer;
  export default bytes;
}
