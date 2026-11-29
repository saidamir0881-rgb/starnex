import type { ProviderOrderRequest,ProviderResult,ProviderStatus } from "./types";
import { providerOrderRequestSchema } from "./schemas";
export class PayStarsService {
  async getStatus():Promise<ProviderStatus>{return "unconfigured"}
  async getBalance():Promise<ProviderResult<never>>{return {ok:false,error:"PayStars API hali ulanmagan"}}
  async validateUsername(_username:string):Promise<ProviderResult<never>>{return {ok:false,error:"PayStars API hali ulanmagan"}}
  async getStarsPrice(_amount:number):Promise<ProviderResult<never>>{return {ok:false,error:"PayStars API hali ulanmagan"}}
  async createStarsOrder(input:ProviderOrderRequest):Promise<ProviderResult<never>>{providerOrderRequestSchema.parse(input);return {ok:false,error:"PayStars API hali ulanmagan"}}
  async createPremiumOrder(input:ProviderOrderRequest):Promise<ProviderResult<never>>{providerOrderRequestSchema.parse(input);return {ok:false,error:"PayStars API hali ulanmagan"}}
  async getOrderStatus(_providerOrderId:string):Promise<ProviderResult<never>>{return {ok:false,error:"PayStars API hali ulanmagan"}}
  async refund(_providerOrderId:string):Promise<ProviderResult<never>>{return {ok:false,error:"PayStars API hali ulanmagan"}}
}
