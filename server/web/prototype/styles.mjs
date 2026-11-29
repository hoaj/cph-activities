import {layers,namedFlavor} from "@protomaps/basemaps";
const o={};for(const f of ["white","light"])o[f]=layers("protomaps",namedFlavor(f),{lang:"da"}).filter(l=>l.id!=="pois").map(l=>JSON.parse(JSON.stringify(l).replaceAll("Noto Sans Devanagari Regular v1","Noto Sans Regular")));
await Bun.write(process.argv[2],JSON.stringify(o));
