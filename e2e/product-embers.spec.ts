import { domainScenarios } from "./product-burning-scenarios";
import { scenarios as controlsScenarios } from "./product-burning-controls-scenarios";

domainScenarios("e2e/product-embers.spec.ts", controlsScenarios);
