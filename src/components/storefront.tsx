"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowRight, BadgeCheck, Clock3, Copy, Gem, House, LoaderCircle, PackageCheck, ShieldCheck, Sparkles, Star, Wallet, X } from "lucide-react";
import { toast } from "sonner";
import { usernameSchema } from "@/lib/validation";

type StoreView = "home" | "stars" | "premium" | "balance" | "orders";
type User = { _id: string; name: string; username: string; balance: number; role: "user" | "admin"; isGuest?: boolean };
type Price = { _id: string; productType: "stars" | "premium"; packageValue: number; price: number; isActive: boolean };
type Order = { _id: string; productType: string; packageValue: number; telegramUsername: string; price: number; status: string; createdAt: string };
type Payment = { _id: string; amount: number; baseAmount: number; surcharge: number; expiresAt: string; status: string; provider: string; card?: string; createdAt: string };
type Ledger = { _id: string; type: string; amount: number; description: string; createdAt: string };
type PaymentProvider = "hamyon" | "setup_required";

const format = (n: number) => new Intl.NumberFormat("uz-UZ").format(n) + " so‘m";
const orderStatus: Record<string, string> = { pending: "Kutilmoqda", processing: "Jarayonda", succeeded: "Bajarildi", cancelled: "Bekor qilindi", refunded: "Qaytarildi" };
const paymentStatus: Record<string, string> = { pending: "To‘lov kutilmoqda", awaiting_review: "Tekshirilmoqda", succeeded: "To‘landi", failed: "Bekor qilindi", expired: "Muddati tugadi" };
const routes: { key: StoreView; href: string; label: string; icon: typeof House }[] = [
  { key: "home", href: "/", label: "Do‘kon", icon: House },
  { key: "stars", href: "/stars", label: "Stars", icon: Star },
  { key: "premium", href: "/premium", label: "Premium", icon: Gem },
  { key: "balance", href: "/balance", label: "Balans", icon: Wallet },
  { key: "orders", href: "/orders", label: "Buyurtmalar", icon: PackageCheck },
];

function PaymentCard({ payment, onCopy }: { payment: Payment; onCopy: (value: string) => void }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const seconds = Math.max(0, Math.floor((new Date(payment.expiresAt).getTime() - now) / 1000));
  return <article className="payment-card">
    <div className="payment-top"><div><span className="eyebrow-small">TO‘LOV SO‘ROVI</span><strong className="pay-amount">{format(payment.amount)}</strong></div><span className={`pill ${payment.status}`}>{paymentStatus[payment.status] || payment.status}</span></div>
    {payment.status === "pending" && <>
      <div className="pay-details"><div><span>Balansga tushadi</span><b>{format(payment.baseAmount)}</b></div><div><span>Kartaga yuboring</span><b>{payment.card || "Karta olinmadi"}</b><button className="icon-button" onClick={() => payment.card && onCopy(payment.card)} aria-label="Karta raqamini nusxalash"><Copy size={14}/></button></div></div>
      <div className="timer"><Clock3 size={15}/> {seconds > 0 ? <>To‘lov muddati: {String(Math.floor(seconds / 60)).padStart(2, "0")}:{String(seconds % 60).padStart(2, "0")}</> : "To‘lov muddati tugadi"}</div>
      <p className="muted tiny payment-auto-note"><BadgeCheck size={14}/> Pul tushgach, HamyonAPI to‘lovni o‘zi tasdiqlaydi. Chek yuborish shart emas.</p>
    </>}
  </article>;
}

function OrderList({ orders }: { orders: Order[] }) {
  if (!orders.length) return <div className="store-empty"><PackageCheck size={24}/><b>Buyurtmalar hali yo‘q</b><span>Do‘kondan paket tanlaganingizda shu yerda ko‘rinadi.</span><Link className="btn btn-primary" href="/stars">Stars paketlarini ko‘rish</Link></div>;
  return <div className="history-card">{orders.map(order => <div className="history-row" key={order._id}><div><b>{order.productType === "stars" ? `${order.packageValue.toLocaleString("uz-UZ")} Stars` : `Premium · ${order.packageValue} oy`}</b><small>@{order.telegramUsername} · {new Date(order.createdAt).toLocaleDateString("uz-UZ")}</small></div><div className="history-end"><b>{format(order.price)}</b><span className={`pill ${order.status}`}>{orderStatus[order.status] || order.status}</span></div></div>)}</div>;
}

function LedgerList({ rows }: { rows: Ledger[] }) {
  const labels: Record<string, string> = { deposit: "Balans to‘ldirish", purchase: "Xarid", refund: "Pul qaytarish", adjustment: "Balans tuzatishi" };
  return <div className="history-card ledger-card"><h3>Tranzaksiyalar tarixi</h3>{rows.length ? rows.map(row => <div className="history-row" key={row._id}><div><b>{labels[row.type] || row.type}</b><small>{row.description} · {new Date(row.createdAt).toLocaleDateString("uz-UZ")}</small></div><div className="history-end"><b>{format(row.amount)}</b></div></div>) : <p className="muted">Tranzaksiyalar hozircha yo‘q.</p>}</div>;
}

export function Storefront({ view = "home" }: { view?: StoreView }) {
  const [user, setUser] = useState<User | null>(null);
  const [prices, setPrices] = useState<Price[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [ledger, setLedger] = useState<Ledger[]>([]);
  const [paymentProvider, setPaymentProvider] = useState<PaymentProvider>("setup_required");
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Price | null>(null);
  const [telegram, setTelegram] = useState("");
  const [topup, setTopup] = useState("");
  const [busy, setBusy] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const [adminEmail, setAdminEmail] = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  const [adminProducts, setAdminProducts] = useState<Price[]>([]);
  const [adminOrders, setAdminOrders] = useState<Order[]>([]);

  const refresh = useCallback(async () => {
    try {
      const sessionResponse = await fetch("/api/session", { method: "POST" });
      const sessionData = await sessionResponse.json();
      if (!sessionResponse.ok) throw new Error(sessionData.error);
      setUser(sessionData.user);
      const [priceResponse, orderResponse, paymentResponse, configResponse, ledgerResponse] = await Promise.all([
        fetch("/api/pricing"), fetch("/api/orders"), fetch("/api/payments"), fetch("/api/config"), fetch("/api/transactions"),
      ]);
      const [priceData, orderData, paymentData, configData, ledgerData] = await Promise.all([
        priceResponse.json(), orderResponse.json(), paymentResponse.json(), configResponse.json(), ledgerResponse.json(),
      ]);
      setPrices(priceData.products || []);
      setOrders(orderData.orders || []);
      setPayments(paymentData.payments || []);
      setPaymentProvider(configData.paymentProvider === "hamyon" ? "hamyon" : "setup_required");
      setLedger(ledgerData.transactions || []);
      const savedUsername = localStorage.getItem("starnex_telegram");
      if (savedUsername) setTelegram(savedUsername);
    } catch {
      toast.error("Do‘kon serveriga ulanib bo‘lmadi");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => { if (user?.role === "admin") void loadAdmin(); }, [user?.role]);
  useEffect(() => {
    if (!payments.some(payment => payment.provider === "hamyon" && ["pending", "expired"].includes(payment.status) && Date.now() - new Date(payment.createdAt).getTime() < 60 * 60 * 1000)) return;
    const timer = setInterval(async () => {
      try {
        const [paymentResponse, balanceResponse, ledgerResponse] = await Promise.all([fetch("/api/payments"), fetch("/api/user/balance"), fetch("/api/transactions")]);
        const [paymentData, balanceData, ledgerData] = await Promise.all([paymentResponse.json(), balanceResponse.json(), ledgerResponse.json()]);
        if (paymentResponse.ok) setPayments(paymentData.payments || []);
        if (balanceResponse.ok && typeof balanceData.balance === "number") setUser(current => current ? { ...current, balance: balanceData.balance } : current);
        if (ledgerResponse.ok) setLedger(ledgerData.transactions || []);
      } catch { /* Keyingi tekshiruvda qayta urinadi. */ }
    }, 15000);
    return () => clearInterval(timer);
  }, [payments]);

  const stars = useMemo(() => prices.filter(price => price.productType === "stars" && price.isActive).sort((a, b) => a.packageValue - b.packageValue), [prices]);
  const premium = useMemo(() => [3, 6, 12].map(months => prices.find(price => price.productType === "premium" && price.packageValue === months)), [prices]);

  const makePayment = async (event: React.FormEvent) => {
    event.preventDefault();
    const amount = Number(topup);
    if (!Number.isSafeInteger(amount) || amount < 1000 || amount > 10_000_000) { toast.error("Summani 1 000–10 000 000 so‘m oralig‘ida kiriting"); return; }
    if (paymentProvider !== "hamyon") { toast.error("Avtomatik to‘lovni ishga tushirish uchun STARNEX ochiq HTTPS domeniga joylanishi kerak"); return; }
    setBusy(true);
    try {
      const response = await fetch("/api/payments", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ amount }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "To‘lov yaratilmadi");
      toast.success("HamyonAPI to‘lovni yaratdi");
      setTopup("");
      await refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "To‘lov yaratilmadi");
    } finally { setBusy(false); }
  };

  const buy = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selected) return;
    const valid = usernameSchema.safeParse(telegram);
    if (!valid.success) { toast.error("Telegram username noto‘g‘ri"); return; }
    setBusy(true);
    try {
      const response = await fetch("/api/orders", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ productType: selected.productType, packageValue: selected.packageValue, telegramUsername: valid.data, idempotencyKey: crypto.randomUUID() }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Buyurtma yaratilmadi");
      toast.success("Buyurtma qabul qilindi");
      localStorage.setItem("starnex_telegram", valid.data);
      setTelegram(valid.data);
      setSelected(null);
      await refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Buyurtma yaratilmadi");
    } finally { setBusy(false); }
  };

  const loadAdmin = async () => {
    const [priceResponse, orderResponse] = await Promise.all([fetch("/api/admin/pricing"), fetch("/api/admin/orders")]);
    const [priceData, orderData] = await Promise.all([priceResponse.json(), orderResponse.json()]);
    if (!priceResponse.ok) return;
    setAdminProducts(priceData.products || []);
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
  const savePrice = async (product: Price) => {
    const response = await fetch("/api/admin/pricing", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: product._id, price: product.price, isActive: product.isActive }) });
    const data = await response.json();
    if (!response.ok) { toast.error(data.error || "Narx saqlanmadi"); return; }
    toast.success("Narx saqlandi"); await refresh(); await loadAdmin();
  };
  const editPrice = (id: string, key: "price" | "isActive", value: number | boolean) => setAdminProducts(rows => rows.map(row => row._id === id ? { ...row, [key]: value } : row));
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
      <section className="shop-hero"><div className="hero-copy"><span className="hero-kicker"><span className="live-dot"/> TELEGRAM UCHUN RAQAMLI DO‘KON</span><h1>Stars va Premium.<br/><span>Oson xarid qiling.</span></h1><p>Kerakli paketni tanlang, username’ingizni yozing — buyurtmangiz tayyor.</p><div className="hero-buttons"><Link href="/stars" className="btn btn-primary">Stars paketlarini ko‘rish <ArrowRight size={16}/></Link><Link href="/premium" className="hero-secondary">Premium tariflari <ArrowRight size={15}/></Link></div></div><div className="hero-art" aria-hidden="true"><div className="hero-orbit orbit-one"/><div className="hero-orbit orbit-two"/><div className="hero-star-main">★</div><div className="hero-star-small">✦</div><div className="hero-chip chip-top">⭐ 100 Stars</div><div className="hero-chip chip-bottom">✦ Premium</div></div></section>
      <div className="trust-row"><span><ShieldCheck size={16}/> Xavfsiz balans</span><span><Clock3 size={16}/> Tezkor buyurtma</span><span><BadgeCheck size={16}/> To‘lov avtomatik tekshiriladi</span></div>
      <section className="shop-section"><div className="section-heading"><div><span className="eyebrow-small">KO‘P TANLANADI</span><h2>Stars paketlari</h2></div><Link className="view-all" href="/stars">Barchasini ko‘rish <ArrowRight size={15}/></Link></div>
        <div className="shop-product-grid">{stars.slice(0, 4).map((product, index) => <button className="shop-product-card" key={product._id} onClick={() => setSelected(product)}><span className="product-icon"><Star size={21} fill="currentColor"/></span>{index === 1 && <span className="product-tag">Mashhur</span>}<b>{product.packageValue.toLocaleString("uz-UZ")}</b><span className="product-units">Telegram Stars</span><span className="product-card-bottom"><strong>{format(product.price)}</strong><span className="circle-arrow"><ArrowRight size={15}/></span></span></button>)}</div>
        {!stars.length && <div className="store-empty">Hozircha paketlar yo‘q.</div>}
      </section>
      <section className="home-shortcuts"><Link href="/premium" className="shortcut-card premium-shortcut"><span className="shortcut-icon"><Gem size={20}/></span><span><small>TELEGRAM PREMIUM</small><b>3, 6 yoki 12 oylik tarif</b></span><ArrowRight size={17}/></Link><Link href="/balance" className="shortcut-card balance-shortcut"><span className="shortcut-icon"><Wallet size={20}/></span><span><small>HAMYONINGIZ</small><b>Balansni to‘ldirish</b></span><ArrowRight size={17}/></Link></section>
    </>}

    {view === "stars" && <section className="catalog-page"><div className="page-heading"><span className="page-icon stars-icon"><Star size={20} fill="currentColor"/></span><div><span className="eyebrow-small">TELEGRAM STARS</span><h1>Stars paketlari</h1><p>Kerakli miqdorni tanlab, username orqali buyurtma bering.</p></div></div><div className="shop-product-grid full-grid">{stars.map((product, index) => <button className="shop-product-card" key={product._id} onClick={() => setSelected(product)}><span className="product-icon"><Star size={21} fill="currentColor"/></span>{index === 4 && <span className="product-tag">Mashhur</span>}<b>{product.packageValue.toLocaleString("uz-UZ")}</b><span className="product-units">Telegram Stars</span><span className="product-card-bottom"><strong>{format(product.price)}</strong><span className="circle-arrow"><ArrowRight size={15}/></span></span></button>)}</div>{!stars.length && <div className="store-empty">Hozircha Stars paketlari topilmadi.</div>}</section>}

    {view === "premium" && <section className="catalog-page"><div className="page-heading"><span className="page-icon premium-icon"><Gem size={20}/></span><div><span className="eyebrow-small">TELEGRAM PREMIUM</span><h1>Premium tariflari</h1><p>O‘zingizga mos obuna muddatini tanlang.</p></div></div><div className="premium-shop-grid">{premium.map((product, index) => <article className="premium-shop-card" key={index}><span className="premium-card-icon"><Sparkles size={22}/></span><span className="product-units">TELEGRAM PREMIUM</span><h2>{[3, 6, 12][index]} oy</h2>{product?.isActive ? <><strong>{format(product.price)}</strong><button className="btn btn-primary" onClick={() => setSelected(product)}>Tarifni tanlash <ArrowRight size={15}/></button></> : <><strong className="price-wait">Narx tez orada</strong><button className="btn btn-outline" disabled>Hozircha mavjud emas</button></>}</article>)}</div><p className="premium-note"><ShieldCheck size={15}/> Premium narxlari admin tomonidan belgilanadi. Narx qo‘yilgach xarid ochiladi.</p></section>}

    {view === "balance" && <section className="account-page"><div className="page-heading"><span className="page-icon balance-page-icon"><Wallet size={20}/></span><div><span className="eyebrow-small">SHAXSIY HAMYON</span><h1>Balans</h1><p>Hisobingizni to‘ldiring va to‘lov holatini shu yerda kuzating.</p></div></div><div className="balance-page-grid"><article className="wallet-card"><span className="eyebrow-small">MAVJUD BALANS</span><strong>{format(user?.balance || 0)}</strong><span className="wallet-caption">Xaridlar uchun foydalanishga tayyor</span><form className="topup-row" onSubmit={makePayment}><input aria-label="To‘ldirish summasi" type="number" min="1000" max="10000000" step="1" value={topup} onChange={event => setTopup(event.target.value)} placeholder="Summa (kamida 1 000 so‘m)"/><button className="btn btn-primary" disabled={busy || paymentProvider !== "hamyon"}>{busy ? "Kuting…" : "To‘lov yaratish"}<ArrowRight size={15}/></button></form>{paymentProvider !== "hamyon" && <p className="setup-notice"><Clock3 size={15}/> Avtomatik to‘lov domen sozlangach yoqiladi.</p>}<p className="wallet-security"><ShieldCheck size={15}/> Pul HamyonAPI tasdiqlagandan keyin balansga qo‘shiladi. Chek yuborilmaydi.</p></article><aside className="wallet-help"><span className="help-icon"><BadgeCheck size={19}/></span><h3>Qanday to‘ldiriladi?</h3><p>Summa kiriting. HamyonAPI sizga noyob to‘lov summasi va karta raqamini beradi. Pul tushishi bilan balans avtomatik yangilanadi.</p><span className="help-time"><Clock3 size={14}/> To‘lov 5 daqiqa amal qiladi</span></aside></div>
        <div className="account-list"><div className="section-heading"><div><span className="eyebrow-small">HAMYON FAOLIYATI</span><h2>To‘lovlar</h2></div></div>{payments.length ? payments.map(payment => <PaymentCard key={payment._id} payment={payment} onCopy={copyText}/>) : <div className="store-empty compact-empty">Hali to‘lov so‘rovi yo‘q.</div>}</div><div className="account-list"><LedgerList rows={ledger}/></div>
      </section>}

    {view === "orders" && <section className="account-page"><div className="page-heading"><span className="page-icon orders-page-icon"><PackageCheck size={20}/></span><div><span className="eyebrow-small">XARIDLARINGIZ</span><h1>Buyurtmalar</h1><p>Buyurtma holatini shu yerdan kuzatib boring.</p></div></div><OrderList orders={orders}/></section>}

    {user?.role === "admin" && <section className="admin-shop-panel"><div className="section-heading"><div><span className="eyebrow-small">ADMIN</span><h2>Do‘kon boshqaruvi</h2></div><button className="btn btn-outline" onClick={() => void loadAdmin()}>Yangilash</button></div><div className="history-card"><h3>Faol buyurtmalar ({adminOrders.filter(order => ["pending", "processing"].includes(order.status)).length})</h3>{adminOrders.filter(order => ["pending", "processing"].includes(order.status)).map(order => <div className="history-row" key={order._id}><div><b>@{order.telegramUsername} · {order.productType === "stars" ? `${order.packageValue} Stars` : `Premium ${order.packageValue} oy`}</b><small>{format(order.price)} · {orderStatus[order.status]}</small></div><div className="admin-actions"><button className="btn btn-outline" onClick={() => void changeOrder(order._id, "processing")}>Jarayonda</button><button className="btn btn-primary" onClick={() => void changeOrder(order._id, "succeeded")}>Bajarildi</button><button className="btn btn-danger" onClick={() => void changeOrder(order._id, "cancelled")}>Bekor qilish</button></div></div>)}{!adminOrders.length && <p className="muted">Faol buyurtmalar yo‘q.</p>}</div><div className="history-card price-editor"><h3>Tarif narxlari</h3>{adminProducts.map(product => <div className="price-row" key={product._id}><span>{product.productType === "stars" ? `${product.packageValue} Stars` : `Premium · ${product.packageValue} oy`}</span><input type="number" min="0" value={product.price} onChange={event => editPrice(product._id, "price", Number(event.target.value))}/><label><input type="checkbox" checked={product.isActive} onChange={event => editPrice(product._id, "isActive", event.target.checked)}/> Faol</label><button className="btn btn-outline" onClick={() => void savePrice(product)}>Saqlash</button></div>)}</div></section>}

    <footer className="shop-footer"><span>© 2026 STARNEX</span>{user?.role === "admin" ? <button className="admin-link" onClick={async () => { await fetch("/api/auth/logout", { method: "POST" }); await refresh(); }}>Admin hisobidan chiqish</button> : <button className="admin-link" onClick={() => setAdminOpen(true)}>Admin</button>}</footer>
    <nav className="mobile-tabs" aria-label="Pastki navigatsiya">{routes.map(route => { const Icon = route.icon; return <Link key={route.key} href={route.href} className={view === route.key ? "mobile-tab active" : "mobile-tab"}><Icon size={19}/><span>{route.label}</span></Link>; })}</nav>

    {selected && <div className="modal-backdrop" onClick={() => setSelected(null)}><section className="modal" onClick={event => event.stopPropagation()}><button className="modal-close" onClick={() => setSelected(null)} aria-label="Yopish"><X size={18}/></button><span className="eyebrow-small">BUYURTMA</span><h2>{selected.productType === "stars" ? `${selected.packageValue.toLocaleString("uz-UZ")} Telegram Stars` : `Telegram Premium · ${selected.packageValue} oy`}</h2><p className="modal-price">{format(selected.price)}</p><form onSubmit={buy}><label htmlFor="tg-username">Telegram username</label><input id="tg-username" autoFocus value={telegram} onChange={event => setTelegram(event.target.value)} placeholder="@username" required/><p className="muted tiny">Telegram parolingiz kerak emas.</p><button className="btn btn-primary full" disabled={busy}>{busy ? "Yuborilmoqda…" : "Balansdan xarid qilish"}</button>{(user?.balance || 0) < selected.price && <Link className="modal-topup" href="/balance">Balansni to‘ldirish <ArrowRight size={14}/></Link>}</form></section></div>}
    {adminOpen && <div className="modal-backdrop" onClick={() => setAdminOpen(false)}><section className="modal" onClick={event => event.stopPropagation()}><button className="modal-close" onClick={() => setAdminOpen(false)} aria-label="Yopish"><X size={18}/></button><span className="eyebrow-small">ADMIN KIRISHI</span><h2>Do‘kon boshqaruvi</h2><form onSubmit={adminLogin}><label>Email</label><input type="email" value={adminEmail} onChange={event => setAdminEmail(event.target.value)} required/><label>Parol</label><input type="password" value={adminPassword} onChange={event => setAdminPassword(event.target.value)} required/><button className="btn btn-primary full" disabled={busy}>Kirish</button></form></section></div>}
  </main>;
}
