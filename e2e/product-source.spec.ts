import { domainScenarios } from "./product-burning-scenarios";
import { scenarios as sourceScenarios } from "./product-burning-source-scenarios";

domainScenarios("e2e/product-source.spec.ts", sourceScenarios);
