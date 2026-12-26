declare module "*.geojson" {
  const collection: import("./city").GeoJson;
  export default collection;
}
