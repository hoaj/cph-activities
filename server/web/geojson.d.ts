declare module "*.geojson" {
  const areas: { features: { properties: { id: string; name: string; postcode: string; frame: [number, number, number, number] } }[] };
  export default areas;
}
