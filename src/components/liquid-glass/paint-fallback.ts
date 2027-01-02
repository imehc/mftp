import { createContext } from "react";

/** 同一页面代次降级后保持静态，迟到的模块和画布不能再次接管。 */
export const MaterialPaintFallbackContext = createContext(false);
