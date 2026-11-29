# STARNEX

Telegram Stars va Premium uchun o‘zbek tilidagi mini-do‘kon. Katalog, Stars, Premium, balans va buyurtmalar alohida qulay bo‘limlarda. Mijoz akkaunt ochmaydi: sayt anonim sessiyani avtomatik yaratadi.

## Ishga tushirish

```powershell
npm install
Copy-Item .env.example .env.local
```

`.env.local` faylida `MONGODB_URI`, kamida 32 belgili `AUTH_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` va `HAMYON_SHOP_ID` / `HAMYON_SHOP_KEY` qiymatlarini sozlang. HamyonAPI karta raqami va noyob to‘lov summasini har bir so‘rovda qaytaradi. MongoDB Atlas’da database user va IP access ruxsatini kiriting. So‘ng:

```powershell
npm run seed:catalog
npm run seed:admin
npm run dev
```

Do‘kon: `http://localhost:3000`. Admin elektron pochtasi va paroli `.env.local`dan olinadi; admin kirish oynasi do‘kon sahifasining o‘zida.

## To‘lov va buyurtmalar

- Stars paketlari so‘mda belgilanadi. Premium 3, 6 va 12 oylik tariflari admin narx kiritmaguncha xaridga ochilmaydi.
- Server `POST /payment/create` so‘rovi bilan noyob summali to‘lov ochadi; API qaytargan karta va summani mijozga ko‘rsatadi. Hamyon to‘lov muddati 5 daqiqa. Chek yuborish bosqichi yo‘q.
- Hamyon `complete_url`da `paid` yuborganda server `md5(shop_id + payment_id + amount + shop_key)` imzosini tekshiradi, tranzaksiyani idempotent qayta ishlaydi va balansni bir marta oshiradi. `cancel` balansni oshirmaydi. Callback manzillari production domenida ochiq bo‘lishi shart.
- Callback kechiksa, faol sahifa so‘nggi to‘lov holatini HamyonAPI’dan davriy tekshiradi; faqat mos shop, order, payment ID va summa tasdiqlansa balans yangilanadi.
- Buyurtma narxi serverdan olinadi. Balans yetarli bo‘lsa, server yechadi va tranzaksiya tarixini yozadi. Admin buyurtmani boshqaradi; tashqi yetkazib berish API ulanmagan.
- Buyurtma, balans va tranzaksiya tarixi alohida bo‘limlarda. Balansni client tomondan o‘zgartirib bo‘lmaydi.

Hamyon do‘koni sozlamalarida production domeningiz uchun quyidagi callback manzillarini kiriting: `https://SIZNING-DOMEN/api/payments/hamyon/prepare` va `https://SIZNING-DOMEN/api/payments/hamyon/complete`. `APP_URL` production muhitida ochiq HTTPS domen bo‘lishi kerak; `localhost` callback’lariga Hamyon serveri yeta olmaydi. `shop_key` faqat serverdagi `.env.local` faylida qolsin, brauzerga chiqarmang. Kalit skrinshotda ko‘ringani sababli, ommaviy ishga tushirishdan oldin Hamyon botda yangilab, `.env.local`ga yangi kalitni kiriting.

## Tekshiruvlar

```powershell
npm run typecheck
npm run lint
npm test
npm run build
```

MongoDB Atlas tranzaksiyalari replica set talab qiladi. `MONGODB_URI` maxfiy qiymat; uni git’ga qo‘shmang. Lokal sirlar `.env.local` faylida saqlanadi.
