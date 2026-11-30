import { domainScenarios } from "./product-burning-scenarios";
import { scenarios as runtimeScenarios } from "./product-burning-runtime-scenarios";

domainScenarios("e2e/product-viewport.spec.ts", runtimeScenarios);
