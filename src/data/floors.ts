import hospitalJson from "./hospital.json";
import type { FloorLayout, RoomDef } from "../types";

/**
 * Expanded single-floor hospital layout (88 m x 68 m) loaded directly from hospital.json.
 */
export const HOSPITAL_LAYOUT = hospitalJson as unknown as FloorLayout;

export const SEARCHABLE_DESTINATIONS: RoomDef[] = HOSPITAL_LAYOUT.rooms.filter(
  (r) => r.searchable
);
