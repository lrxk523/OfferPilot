import { loadConfig } from "./config";
import { JsonRepository } from "./repository";
import { MockPlatformAdapter } from "./adapters/mock-platform";
import { OfferPilotService } from "./services/offer-pilot";
import { createServer } from "./server";

const config = loadConfig();
const repository = await JsonRepository.open(config.dataFile);
const platform = new MockPlatformAdapter();
const service = new OfferPilotService(repository, config, platform);
const app = await createServer(service, config);
await app.listen({ host: config.host, port: config.port });
console.log(`OfferPilot local server: http://${config.host}:${config.port}`);
