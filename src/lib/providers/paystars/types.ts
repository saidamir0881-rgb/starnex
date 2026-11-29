export type PayStarsKind = "stars" | "premium";
export type PayStarsStatus = "pending" | "processing" | "completed" | "failed";
export type UsernameCheck = { valid: boolean; username: string; nickname: string; photoUrl: string | null; premiumActive: boolean; verificationToken: string; expiresIn: number };
export type UsdQuote = { usd: number };
export type WalletChain = { address: string; memo?: string; contract?: string; qr_url?: string; qr?: string; enabled: boolean; ttl_min?: number };
export type UsdWallet = { usd: { balance: number; micros?: number }; min_deposit?: number; ton?: WalletChain; bsc?: WalletChain; trc20?: WalletChain };
export type PayStarsOrder = { order_id: string | number; status: PayStarsStatus; cost?: number; balance?: number; username?: string };
