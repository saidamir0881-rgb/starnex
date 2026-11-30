"use client";

import Link from "next/link";
import Image from "next/image";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, BadgeCheck, CheckCircle2, Clock3, Copy, LoaderCircle, PackageCheck, Star, Wallet, X, History } from "lucide-react";
import { toast } from "sonner";
import { usernameSchema } from "@/lib/validation";

type StoreView = "home" | "stars" | "balance" | "orders";
type User = { _id: string; name: string; username: string; role: "user" | "admin"; balance: number; isGuest?: boolean };
type Price = { _id: string; productType: "stars"; packageValue: number; isActive: boolean };
type ProductSelection = { productType: "stars"; packageValue: number };
type PurchasePreview = { id: string; productType: "stars"; packageValue: number; telegramUsername: string; nickname: string; photoUrl: string | null; premiumActive: boolean; priceUzs: number; verificationExpiresAt: string };
type Order = { _id: string; productType: string; packageValue: number; telegramUsername: string; price: number; currency?: string; provider?: string; status: string; createdAt: string };
type Deposit = { _id: string; amount: number; baseAmount: number; surcharge: number; card?: string; expiresAt: string; status: string; createdAt: string };

const format = (n: number) => new Intl.NumberFormat("uz-UZ").format(n) + " so‘m";
const formatUsd = (n: number) => `$${n.toFixed(2)} USD`;
const orderStatus: Record<string, string> = { pending: "Kutilmoqda", processing: "Jarayonda", completed: "Bajarildi", succeeded: "Bajarildi", failed: "Xatolik", cancelled: "Bekor qilindi", refunded: "Qaytarildi" };
const routes: { key: StoreView; href: string; label: string; icon: typeof Star }[] = [
  { key: "home", href: "/", label: "Stars", icon: Star },
  { key: "balance", href: "/balance", label: "Balans", icon: Wallet },
  { key: "orders", href: "/orders", label: "Tarix", icon: History },
  { key: "stars", href: "/stars", label: "Paketlar", icon: PackageCheck },
];

function OrderList({ orders }: { orders: Order[] }) {
  if (!orders.length) return <div className="store-empty"><PackageCheck size={24}/><b>Buyurtmalar hali yo‘q</b><span>Do‘kondan paket tanlaganingizda shu yerda ko‘rinadi.</span><Link className="btn btn-primary" href="/stars">Stars paketlarini ko‘rish</Link></div>;
  return <div className="history-card">{orders.map(order => <div className="history-row" key={order._id}><div><b>{order.productType === "stars" ? `${order.packageValue.toLocaleString("uz-UZ")} Stars` : `Premium · ${order.packageValue} oy`}</b><small>@{order.telegramUsername} · {new Date(order.createdAt).toLocaleDateString("uz-UZ")}</small></div><div className="history-end"><b>{order.currency === "USD" ? formatUsd(order.price) : format(order.price)}</b><span className={`pill ${order.status}`}>{orderStatus[order.status] || order.status}</span></div></div>)}</div>;
}

export function Storefront({ view = "home" }: { view?: StoreView }) {
  const [user, setUser] = useState<User | null>(null);
  const [prices, setPrices] = useState<Price[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [paystarsConfigured, setPaystarsConfigured] = useState(false);
  const [hamyonConfigured, setHamyonConfigured] = useState(false);
  const [deposits, setDeposits] = useState<Deposit[]>([]);
  const [deposit, setDeposit] = useState<Deposit | null>(null);
  const [depositAmount, setDepositAmount] = useState("50000");
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<ProductSelection | null>(null);
  const [purchasePreview, setPurchasePreview] = useState<PurchasePreview | null>(null);
  const [telegram, setTelegram] = useState("");
  const [busy, setBusy] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const [adminEmail, setAdminEmail] = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  const [adminOrders, setAdminOrders] = useState<Order[]>([]);
  const pollCursor = useRef(0);

  const refresh = useCallback(async () => {
    try {
      const sessionResponse = await fetch("/api/session", { method: "POST" });
      const sessionData = await sessionResponse.json();
      if (!sessionResponse.ok) throw new Error(sessionData.error);
      setUser(sessionData.user);
      const [priceResponse, orderResponse, configResponse, paymentsResponse] = await Promise.all([
        fetch("/api/pricing"), fetch("/api/orders"), fetch("/api/config"), fetch("/api/payments"),
      ]);
      const [priceData, orderData, configData, paymentsData] = await Promise.all([
        priceResponse.json(), orderResponse.json(), configResponse.json(), paymentsResponse.json(),
      ]);
      setPrices(priceData.products || []);
      setOrders(orderData.orders || []);
      setPaystarsConfigured(configData.paystarsConfigured === true);
      setHamyonConfigured(configData.hamyonConfigured === true);
      if (paymentsResponse.ok) {
        setDeposits(paymentsData.payments || []);
        setUser(current => current ? { ...current, balance: paymentsData.balance || 0 } : current);
      }
      const savedUsername = localStorage.getItem("starnex_telegram");
      const telegramUsername = (window as Window & { Telegram?: { WebApp?: { initDataUnsafe?: { user?: { username?: string } } } } }).Telegram?.WebApp?.initDataUnsafe?.user?.username;
      // Telegram's client-side initData is used only to prefill the form; the server still verifies the username with PayStars.
      if (savedUsername) setTelegram(savedUsername);
      else if (telegramUsername) setTelegram(telegramUsername);
    } catch {
      toast.error("Do‘kon serveriga ulanib bo‘lmadi");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => { if (user?.role === "admin") void loadAdmin(); }, [user?.role]);
  useEffect(() => {
    if (!orders.some(order => ["pending", "processing"].includes(order.status))) return;
    const timer = setInterval(async () => {
      try {
        const pendingOrders = orders.filter(order => ["pending", "processing"].includes(order.status));
        if (!pendingOrders.length) return;
        const start = pollCursor.current % pendingOrders.length;
        const batch = [...pendingOrders, ...pendingOrders].slice(start, start + Math.min(5, pendingOrders.length));
        pollCursor.current = (start + batch.length) % pendingOrders.length;
        const results = await Promise.all(batch.map(order => fetch(`/api/orders/${order._id}`).then(response => response.ok ? response.json() : null)));
        const updates = new Map(results.filter(Boolean).map((result: any) => [result.order._id, result.order]));
        setOrders(current => current.map(order => updates.get(order._id) || order));
      } catch { /* Order polling retries on the next interval. */ }
    }, 10_000);
    return () => clearInterval(timer);
  }, [orders]);
  const stars = useMemo(() => prices.filter(price => price.productType === "stars" && price.isActive).sort((a, b) => a.packageValue - b.packageValue), [prices]);

  const prepareBuy = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selected) return;
    const valid = usernameSchema.safeParse(telegram);
    if (!valid.success) { toast.error("Telegram username noto‘g‘ri"); return; }
    if (!paystarsConfigured) { toast.error("PayStars API kaliti serverga qo‘shilmagan"); return; }
    setBusy(true);
    try {
      const response = await fetch("/api/orders/prepare", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ productType: selected.productType, packageValue: selected.packageValue, telegramUsername: valid.data }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Username tekshirilmadi");
      setPurchasePreview(data.draft);
      localStorage.setItem("starnex_telegram", valid.data);
      setTelegram(valid.data);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Username tekshirilmadi");
    } finally { setBusy(false); }
  };

  const confirmBuy = async () => {
    if (!purchasePreview) return;
    setBusy(true);
    try {
      const response = await fetch("/api/orders/confirm", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ draftId: purchasePreview.id }) });
      const data = await response.json();
      if (!response.ok && data.draft) { setPurchasePreview(data.draft); toast.error(data.error || "Yangi narxni ko‘rib qayta tasdiqlang."); return; }
      if (!response.ok) throw new Error(data.error || "Buyurtma yuborilmadi");
      toast.success(data.order?.status === "completed" ? "Xarid bajarildi" : "Buyurtma qabul qilindi. Holatini buyurtmalarda kuzating.");
      setSelected(null); setPurchasePreview(null);
      await refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Buyurtma yuborilmadi");
    } finally { setBusy(false); }
  };

  const createDeposit = async (event: React.FormEvent) => {
    event.preventDefault(); setBusy(true);
    try {
      const response = await fetch("/api/payments", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ amount: Number(depositAmount) }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Hamyon orqali to‘lov ochilmadi");
      setDeposit(data.payment); toast.success("To‘lov summasi tayyor. Ko‘rsatilgan summani kartaga o‘tkazing.");
    } catch (error) { toast.error(error instanceof Error ? error.message : "To‘lov yaratilmadi"); }
    finally { setBusy(false); }
  };

  const refreshDeposits = useCallback(async () => {
    try {
      const response = await fetch("/api/payments", { cache: "no-store" });
      if (!response.ok) return;
      const data = await response.json(); setDeposits(data.payments || []);
      setUser(current => current ? { ...current, balance: data.balance || 0 } : current);
      const active = (data.payments || []).find((item: Deposit) => item._id === deposit?._id);
      if (active) setDeposit(active);
      if (active?.status === "succeeded" && deposit?.status !== "succeeded") toast.success("To‘lov tasdiqlandi. Balansingiz yangilandi.");
    } catch { /* Poll again on the next interval. */ }
  }, [deposit]);

  useEffect(() => {
    if (!deposit || !["pending", "awaiting_review"].includes(deposit.status)) return;
    const timer = setInterval(() => { void refreshDeposits(); }, 7000);
    return () => clearInterval(timer);
  }, [deposit, refreshDeposits]);

  const loadAdmin = async () => {
    const orderResponse = await fetch("/api/admin/orders");
    const orderData = await orderResponse.json();
    if (!orderResponse.ok) return;
    setAdminOrders(orderData.orders || []);
  };
  const adminLogin = async (event: React.FormEvent) => {
    event.preventDefault(); setBusy(true);
    try {
      const response = await fetch("/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: adminEmail, password: adminPassword }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Kirish amalga oshmadi");
      setAdminOpen(false); setAdminPassword(""); await refresh(); await loadAdmin(); toast.success("Admin rejimi yoqildi");
    } catch (error) { toast.error(error instanceof Error ? error.message : "Kirish amalga oshmadi"); }
    finally { setBusy(false); }
  };
  const changeOrder = async (id: string, status: "processing" | "succeeded" | "cancelled") => {
    const response = await fetch(`/api/admin/orders/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status }) });
    const data = await response.json();
    if (!response.ok) { toast.error(data.error || "Buyurtma yangilanmadi"); return; }
    await refresh(); await loadAdmin(); toast.success("Buyurtma holati saqlandi");
  };
  const copyText = async (value: string) => {
    if (!value) return;
    await navigator.clipboard.writeText(value);
    toast.success("Nusxalandi");
  };

  if (loading) return <main className="shop-frame"><div className="loading"><LoaderCircle className="spin"/> STARNEX ochilyapti…</div></main>;

  return <main className="shop-frame">
    <header className="shop-header">
      <Link className="logo" href="/"><span className="logo-star">✦</span><span>STAR<span className="logo-blue">NEX</span></span></Link>
      <nav className="desktop-nav" aria-label="Asosiy bo‘limlar">{routes.map(route => <Link key={route.key} className={view === route.key ? "nav-link active" : "nav-link"} href={route.href}>{route.label}</Link>)}</nav>
      <Link className="header-balance" href="/balance"><Wallet size={16}/><span>{format(user?.balance || 0)}</span><span className="balance-add">+</span></Link>
    </header>

    {view === "home" && <>
      <section className="tma-balance-row"><div className="tma-brand-icon">✦</div><div className="tma-brand-copy"><b>Starnex</b><small>Telegram Stars do‘koni</small></div><Link className="tma-balance-pill" href="/balance"><span>{format(user?.balance || 0)}</span><i>+</i></Link></section>
      <section className="tma-actions"><button className="tma-action-card" onClick={() => document.getElementById("tma-stars")?.scrollIntoView({ behavior: "smooth" })}><span className="tma-action-icon star-art">★</span><b>Stars olish</b></button><Link className="tma-action-card" href="/balance"><span className="tma-action-icon wallet-art">＋</span><b>Balansni to‘ldirish</b></Link></section>
      <section className="tma-stats"><div className="tma-stats-head"><span className="tma-donut"/><div><b>Savdo statistikasi</b><small>Buyurtmalaringiz holati</small></div></div><div className="tma-stat-tabs"><span className="active">Bugun</span><span>Bu hafta</span><span>Bu oy</span></div><div className="tma-stat-empty">{orders.length ? `${orders.length} ta buyurtmangiz mavjud` : "Bugungi savdolar hali boshlanmadi"}</div></section>
      <section className="shop-section tma-packages" id="tma-stars"><div className="section-heading"><div><span className="eyebrow-small">TELEGRAM UCHUN</span><h2>Stars olish</h2></div><Link className="view-all" href="/stars">Barchasi <ArrowRight size={15}/></Link></div><div className="shop-product-grid">{stars.slice(0, 4).map((product, index) => <button className="shop-product-card" key={product._id} onClick={() => setSelected({ productType: "stars", packageValue: product.packageValue })}><span className="product-icon"><Star size={21} fill="currentColor"/></span>{index === 1 && <span className="product-tag">Mashhur</span>}<b>{product.packageValue.toLocaleString("uz-UZ")}</b><span className="product-units">Telegram Stars</span><span className="product-card-bottom"><strong>{format(product.packageValue * 200)}</strong><span className="circle-arrow"><ArrowRight size={15}/></span></span></button>)}</div>{!stars.length && <div className="store-empty">Hozircha paketlar yo‘q.</div>}</section>
    </>}

    {view === "stars" && <section className="catalog-page"><div className="page-heading"><span className="page-icon stars-icon"><Star size={20} fill="currentColor"/></span><div><span className="eyebrow-small">TELEGRAM STARS</span><h1>Stars paketlari</h1><p>To‘lov saytdagi so‘m balansingizdan yechiladi.</p></div></div><div className="shop-product-grid full-grid">{stars.map((product, index) => <button className="shop-product-card" key={product._id} onClick={() => setSelected({ productType: "stars", packageValue: product.packageValue })}><span className="product-icon"><Star size={21} fill="currentColor"/></span>{index === 4 && <span className="product-tag">Mashhur</span>}<b>{product.packageValue.toLocaleString("uz-UZ")}</b><span className="product-units">Telegram Stars</span><span className="product-card-bottom"><strong>{format(product.packageValue * 200)}</strong><span className="circle-arrow"><ArrowRight size={15}/></span></span></button>)}</div>{!stars.length && <div className="store-empty">Hozircha Stars paketlari topilmadi.</div>}</section>}


    {view === "balance" && <section className="account-page"><div className="page-heading"><span className="page-icon balance-page-icon"><Wallet size={20}/></span><div><span className="eyebrow-small">STARNEX BALANSI</span><h1>Balans</h1><p>So‘m bilan to‘ldiring, tasdiqlangach Stars xaridida foydalaning.</p></div></div><div className="balance-page-grid"><article className="wallet-card"><span className="eyebrow-small">MAVJUD BALANS</span><strong>{format(user?.balance || 0)}</strong><span className="wallet-caption">Hamyon tasdiqlagan to‘lovlar balansingizga avtomatik qo‘shiladi.</span></article><aside className="wallet-help"><span className="help-icon"><BadgeCheck size={19}/></span><h3>Balansni to‘ldirish</h3><p>Summani kiriting. Sizga Hamyon orqali to‘lov uchun karta va noyob summa ko‘rsatiladi.</p><span className="help-time">To‘lov holati avtomatik yangilanadi</span></aside></div><div className="account-list"><div className="section-heading"><div><span className="eyebrow-small">HAMYON TO‘LOVI</span><h2>So‘m bilan to‘ldirish</h2></div></div>{!hamyonConfigured && <p className="setup-notice"><Clock3 size={15}/> Hamyon shop ID, shop key va HTTPS APP_URL serverda sozlanishi kerak.</p>}<div className="balance-page-grid"><form className="history-card" onSubmit={createDeposit}><label htmlFor="deposit-amount">To‘ldirish summasi (so‘m)</label><input id="deposit-amount" type="number" min="1000" max="10000000" step="1000" value={depositAmount} onChange={event => setDepositAmount(event.target.value)} required/><div className="tma-amount-presets">{[10000, 50000, 100000].map(amount => <button type="button" key={amount} onClick={() => setDepositAmount(String(amount))}>{amount.toLocaleString("uz-UZ")}</button>)}</div><button className="btn btn-primary full" disabled={busy || !hamyonConfigured}>{busy ? "Tayyorlanmoqda…" : "To‘lov summasini olish"}</button></form>{deposit && <article className="history-card network-card"><span className="eyebrow-small">TO‘LOV {deposit.status === "succeeded" ? "TASDIQLANDI" : "KUTILMOQDA"}</span><b>{format(deposit.amount)} yuboring</b><span className="muted">Hisobingizga tushadigan summa: {format(deposit.baseAmount)}</span><span className="muted">Karta</span><code>{deposit.card || "Hamyon karta ma’lumoti"}</code>{deposit.card && <button className="btn btn-outline" type="button" onClick={() => void copyText(deposit.card!)}><Copy size={14}/> Karta raqamini nusxalash</button>}<span className="muted">Muddati: {new Date(deposit.expiresAt).toLocaleString("uz-UZ")}</span><button className="btn btn-outline" type="button" onClick={() => void refreshDeposits()}>To‘lovni tekshirish</button></article>}</div></div><div className="account-list"><div className="section-heading"><div><span className="eyebrow-small">TO‘LDIRISHLAR TARIXI</span><h2>Oxirgi to‘lovlar</h2></div></div>{deposits.length ? <div className="history-card">{deposits.map(item => <div className="history-row" key={item._id}><div><b>{format(item.baseAmount)} · {item.status === "succeeded" ? "Tasdiqlandi" : item.status === "failed" || item.status === "expired" ? "Muvaffaqiyatsiz" : "Kutilmoqda"}</b><small>{new Date(item.createdAt).toLocaleString("uz-UZ")}</small></div><div className="history-end"><b>{format(item.amount)}</b></div></div>)}</div> : <div className="store-empty">Hali to‘lovlar yo‘q.</div>}</div></section>}

    {view === "orders" && <section className="account-page"><div className="page-heading"><span className="page-icon orders-page-icon"><PackageCheck size={20}/></span><div><span className="eyebrow-small">XARIDLARINGIZ</span><h1>Buyurtmalar</h1><p>Buyurtma holatini shu yerdan kuzatib boring.</p></div></div><OrderList orders={orders}/></section>}

    {user?.role === "admin" && <section className="admin-shop-panel"><div className="section-heading"><div><span className="eyebrow-small">ADMIN</span><h2>Do‘kon buyurtmalari</h2></div><button className="btn btn-outline" onClick={() => void loadAdmin()}>Yangilash</button></div><div className="history-card"><h3>Faol buyurtmalar ({adminOrders.filter(order => order.provider !== "paystars" && ["pending", "processing"].includes(order.status)).length})</h3>{adminOrders.filter(order => order.provider !== "paystars" && ["pending", "processing"].includes(order.status)).map(order => <div className="history-row" key={order._id}><div><b>@{order.telegramUsername} · {order.productType === "stars" ? `${order.packageValue} Stars` : `Premium ${order.packageValue} oy`}</b><small>{order.currency === "USD" ? formatUsd(order.price) : format(order.price)} · {orderStatus[order.status]}</small></div><div className="admin-actions"><button className="btn btn-outline" onClick={() => void changeOrder(order._id, "processing")}>Jarayonda</button><button className="btn btn-primary" onClick={() => void changeOrder(order._id, "succeeded")}>Bajarildi</button><button className="btn btn-danger" onClick={() => void changeOrder(order._id, "cancelled")}>Bekor qilish</button></div></div>)}{!adminOrders.some(order => order.provider !== "paystars" && ["pending", "processing"].includes(order.status)) && <p className="muted">Qo‘lda boshqariladigan faol buyurtmalar yo‘q. PayStars holatlari avtomatik sinxronlanadi.</p>}</div></section>}

    <footer className="shop-footer"><span>© 2026 STARNEX</span>{user?.role === "admin" ? <button className="admin-link" onClick={async () => { await fetch("/api/auth/logout", { method: "POST" }); await refresh(); }}>Admin hisobidan chiqish</button> : <button className="admin-link" onClick={() => setAdminOpen(true)}>Admin</button>}</footer>
    <nav className="mobile-tabs" aria-label="Pastki navigatsiya">{routes.map(route => { const Icon = route.icon; return <Link key={route.key} href={route.href} className={view === route.key ? "mobile-tab active" : "mobile-tab"}><Icon size={19}/><span>{route.label}</span></Link>; })}</nav>

    {selected && <div className="modal-backdrop" onClick={() => { setSelected(null); setPurchasePreview(null); }}><section className="modal purchase-modal" onClick={event => event.stopPropagation()}><button className="modal-close" onClick={() => { setSelected(null); setPurchasePreview(null); }} aria-label="Yopish"><X size={18}/></button>{!purchasePreview ? <><span className="eyebrow-small">STARS XARIDI</span><h2>{selected.packageValue.toLocaleString("uz-UZ")} Telegram Stars</h2><p className="muted">Narxi: {format(selected.packageValue * 200)}. Avval Telegram username’ni tekshiring.</p><form onSubmit={prepareBuy}><label htmlFor="tg-username">Telegram username</label><input id="tg-username" autoFocus value={telegram} onChange={event => setTelegram(event.target.value)} placeholder="@username" required/><p className="muted tiny">Telegram parolingiz so‘ralmaydi.</p><button className="btn btn-primary full" disabled={busy}>{busy ? "Tekshirilmoqda…" : "Username’ni tekshirish"}</button></form></> : <><span className="eyebrow-small">OLUVCHINI TASDIQLANG</span><h2>{purchasePreview.packageValue.toLocaleString("uz-UZ")} Telegram Stars</h2><div className="recipient-preview">{purchasePreview.photoUrl ? <Image src={purchasePreview.photoUrl} width={56} height={56} alt="Telegram profili" className="recipient-photo" unoptimized/> : <span className="recipient-photo recipient-placeholder"><Star size={22}/></span>}<div><b>{purchasePreview.nickname}</b><span>@{purchasePreview.telegramUsername}</span><small>{purchasePreview.premiumActive ? "Premium faol" : "Premium faol emas"}</small></div></div><p className="quote-line">Xarid narxi <strong>{format(purchasePreview.priceUzs)}</strong></p><p className="muted tiny">Sizning balansingiz: {format(user?.balance || 0)}.</p>{(user?.balance || 0) < purchasePreview.priceUzs && <><p className="muted tiny">Balansingizda mablag‘ yetarli emas.</p><Link className="modal-topup" href="/balance">Balansni so‘m bilan to‘ldirish <ArrowRight size={14}/></Link></>}<div className="confirm-actions"><button className="btn btn-outline" onClick={() => { setPurchasePreview(null); }}>Username’ni almashtirish</button><button className="btn btn-primary" disabled={busy || (user?.balance || 0) < purchasePreview.priceUzs} onClick={() => void confirmBuy()}><CheckCircle2 size={15}/>{busy ? "Yuborilmoqda…" : "Balansdan to‘lab xarid qilish"}</button></div></>}</section></div>}
    {adminOpen && <div className="modal-backdrop" onClick={() => setAdminOpen(false)}><section className="modal" onClick={event => event.stopPropagation()}><button className="modal-close" onClick={() => setAdminOpen(false)} aria-label="Yopish"><X size={18}/></button><span className="eyebrow-small">ADMIN KIRISHI</span><h2>Do‘kon boshqaruvi</h2><form onSubmit={adminLogin}><label>Email</label><input type="email" value={adminEmail} onChange={event => setAdminEmail(event.target.value)} required/><label>Parol</label><input type="password" value={adminPassword} onChange={event => setAdminPassword(event.target.value)} required/><button className="btn btn-primary full" disabled={busy}>Kirish</button></form></section></div>}
  </main>;
}
