import { API_CONFIG } from "./api/config";
import { httpServices } from "./adapters/http";
import { mockServices } from "./adapters/mock";
import type { Services } from "./types";

/** The only entry point UI code uses. Swap implementations here, never in components. */
export const services: Services = API_CONFIG.useMocks ? mockServices : httpServices;
export const IS_DEMO = API_CONFIG.useMocks;
