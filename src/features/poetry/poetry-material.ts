import { createContext, useContext } from "react";

export const PoetryLiquid = createContext(false);

export function usePoetryLiquid() {
  return useContext(PoetryLiquid);
}
