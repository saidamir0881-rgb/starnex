import { paystarsConfigSchema } from "./schemas";
export class PayStarsClient {
  constructor(private readonly config=paystarsConfigSchema.safeParse({apiKey:process.env.PAYSTARS_API_KEY,baseUrl:process.env.PAYSTARS_API_URL})){}
  get status(){return this.config.success?"configured":"unconfigured" as const}
  async request<T>():Promise<T>{throw new Error("PayStars API hali ulanmagan. Rasmiy API hujjatlari kerak.")}
}
