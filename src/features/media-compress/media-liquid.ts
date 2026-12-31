import { createContext, useContext } from "react";

export const MediaLiquid = createContext(false);

export function useMediaLiquid() {
  return useContext(MediaLiquid);
}
