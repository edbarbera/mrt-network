import type { CityData } from "@/cities";
import { diagram } from "./diagram";
import land from "./land.json";
import lines from "./lines.json";
import ops from "./ops.json";
import shapes from "./shapes.json";
import stations from "./stations.json";
import timetable from "./timetable.json";

export const data = { lines, stations, shapes, ops, timetable, land, diagram } as unknown as CityData;
