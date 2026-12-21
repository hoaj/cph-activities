/** A picture is bundled as a file of its own, and its import is its path. */
declare module "*.webp" {
  const path: string;
  export default path;
}
