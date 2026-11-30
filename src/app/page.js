"use client";
import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabaseClient";
import { useCart } from "@/context/CartContext";
import { downloadReceipt } from "@/lib/receipt";

const WHATSAPP_NUMBER = "255754282086";
const LIPA_NAMBA = "58176639";
const NBC_ACCOUNT = "106174003449";
const ACCOUNT_NAME = "Zacharia Luwanja";
const SITE_URL = "https://ishikidijitali.com";

const DEFAULT_COMMISSION_RATE = 0.20;

const NIAGIZE_TIERS = [
  { id: "vidogo", label: "👟 Vitu Vidogo (Viatu, Nguo, Vifaa Vidogo)", fee: 10000 },
  { id: "simu", label: "📱 Simu (iPhone, Samsung, Android)", fee: 25000 },
  { id: "pc", label: "💻 PC / Laptop & Tablet", fee: 45000 },
  { id: "electric_machine", label: "⚙️ Vifaa vya Electric & Mashine", fee: 50000 },
  { id: "mizigo_mikubwa", label: "📦 Mizigo Mikubwa ya Biashara (Jumla / Carton)", fee: 100000 },
];

const CHECKOUT_PAYMENT_OPTIONS = [
  {
    id: "full",
    label: "💳 Malipo Kamili (Sasa)",
    shortLabel: "Malipo Kamili",
    desc: "Lipia jumla yote kupitia Lipa Namba au NBC sasa hivi.",
  },
  {
    id: "installment",
    label: "🗓️ Kidogo Kidogo (Awamu)",
    shortLabel: "Kidogo Kidogo",
    desc: "Lipa sehemu ya awali sasa, kisha malizia kidogo kidogo / mzigo ukifika.",
  },
  {
    id: "on_delivery",
    label: "📦 Baada ya Mzigo Kufika",
    shortLabel: "Mzigo Ukifika",
    desc: "Unalipa ukishapokea mzigo wako (kwa bidhaa zinazoruhusu Pay on Delivery).",
  },
];

const NIAGIZE_PAYMENT_OPTIONS = [
  {
    id: "cash",
    label: "💵 Cash (Malipo Sasa)",
    shortLabel: "Cash",
    desc: "Kulipa kwa cash / Lipa Namba / NBC kuanza mchakato mara moja.",
  },
  {
    id: "on_delivery",
    label: "📦 Mzigo Ukifika",
    shortLabel: "Mzigo Ukifika",
    desc: "Kulipa mzigo ukishafika (utathibitisha masharti na mwakilishi wetu WhatsApp).",
  },
];

function getProductCommissionRate(item) {
  const raw = item.commission;
  if (raw === null || raw === undefined || raw === "") {
    return DEFAULT_COMMISSION_RATE;
  }
  const num = Number(raw);
  if (Number.isNaN(num)) return DEFAULT_COMMISSION_RATE;
  return num > 1 ? num / 100 : num;
}

function getOriginalPrice(product, activePrice) {
  const candidate =
    product?.old_price ??
    product?.original_price ??
    product?.compare_at_price ??
    product?.previous_price ??
    null;
  if (candidate !== null && candidate !== undefined && Number(candidate) > Number(activePrice || 0)) {
    return Number(candidate);
  }
  if (product?.basePrice && Number(product.basePrice) > Number(activePrice || 0)) {
    return Number(product.basePrice);
  }
  return null;
}

function parseJsonSafe(val) {
  if (!val) return null;
  if (typeof val === "object") return val;
  try {
    return JSON.parse(val);
  } catch {
    return null;
  }
}

function detectDistributorAccount() {
  if (typeof window === "undefined") {
    return { code: "", accountName: "", source: "" };
  }

  const params = new URLSearchParams(window.location.search);
  const urlRef = (
    params.get("ref") ||
    params.get("referral") ||
    params.get("distributor") ||
    params.get("affiliate") ||
    ""
  ).trim();

  const accountObjectKeys = [
    "ishiki_active_distributor",
    "ishiki_distributor_user",
    "ishiki_distributor",
    "distributor_account",
    "distributor_session",
    "current_distributor",
    "msambazaji_account",
  ];

  for (const key of accountObjectKeys) {
    const raw = localStorage.getItem(key);
    if (!raw) continue;
    const obj = parseJsonSafe(raw);
    if (obj && typeof obj === "object") {
      const accCode = String(
        obj.code || obj.ref_code || obj.referral_code || obj.distributor_code || obj.username || obj.id || ""
      ).trim();
      const accName = String(
        obj.full_name || obj.name || obj.account_name || obj.username || obj.phone || accCode || ""
      ).trim();
      if (accCode || accName) {
        const finalCode = accCode || accName;
        localStorage.setItem("ishiki_ref_code", finalCode);
        return {
          code: finalCode,
          accountName: accName || finalCode,
          source: "account",
        };
      }
    } else if (String(raw).trim()) {
      const val = String(raw).trim();
      return { code: val, accountName: val, source: "account" };
    }
  }

  const directName = (
    localStorage.getItem("ishiki_distributor_name") ||
    localStorage.getItem("distributor_name") ||
    localStorage.getItem("msambazaji_name") ||
    ""
  ).trim();

  const directCodeKeys = [
    "ishiki_distributor_code",
    "distributor_code",
    "referral_code",
    "msambazaji_code",
    "ishiki_ref_code",
    "ref_code",
  ];

  let savedCode = "";
  for (const k of directCodeKeys) {
    const v = (localStorage.getItem(k) || "").trim();
    if (v) {
      savedCode = v;
      break;
    }
  }

  if (urlRef) {
    localStorage.setItem("ishiki_ref_code", urlRef);
    return {
      code: urlRef,
      accountName: directName && savedCode === urlRef ? directName : urlRef,
      source: directName && savedCode === urlRef ? "account" : "referral_link",
    };
  }

  if (savedCode || directName) {
    const finalCode = savedCode || directName;
    return {
      code: finalCode,
      accountName: directName || finalCode,
      source: directName ? "account" : "referral_link",
    };
  }

  return { code: "", accountName: "", source: "" };
}

function normalizeVariantList(arr) {
  if (!Array.isArray(arr)) return [];
  return arr
    .map((v) => {
      if (typeof v === "string" || typeof v === "number") {
        const str = String(v).trim();
        if (!str) return null;
        return { name: str, image: null, price: null, shipping_fee: null };
      }
      if (v && typeof v === "object") {
        const labelName = v.name ?? v.label ?? v.value ?? v.title ?? v.watt ?? v.size ?? v.color ?? v.type;
        if (labelName === null || labelName === undefined || String(labelName).trim() === "") {
          return null;
        }
        const rawPrice = v.price ?? v.bei ?? null;
        const rawShipping = v.shipping_fee ?? v.shipping ?? null;
        return {
          name: String(labelName).trim(),
          image: v.image || v.image_url || null,
          price: rawPrice !== null && rawPrice !== undefined && rawPrice !== "" ? Number(rawPrice) : null,
          shipping_fee:
            rawShipping !== null && rawShipping !== undefined && rawShipping !== "" ? Number(rawShipping) : null,
        };
      }
      return null;
    })
    .filter(Boolean);
}

function getProductVariants(p) {
  if (!p?.variants) return { sizes: [], colors: [], types: [], options: {} };
  let v = p.variants;
  if (typeof v === "string") {
    try {
      v = JSON.parse(v);
    } catch {
      return { sizes: [], colors: [], types: [], options: {} };
    }
  }
  if (!v || typeof v !== "object") {
    return { sizes: [], colors: [], types: [], options: {} };
  }

  if (Array.isArray(v)) {
    const directList = normalizeVariantList(v);
    return {
      sizes: [],
      colors: [],
      types: [],
      options: directList.length > 0 ? { Chaguo: directList } : {},
    };
  }

  const options = {};
  if (v.options && typeof v.options === "object" && !Array.isArray(v.options)) {
    Object.entries(v.options).forEach(([label, arr]) => {
      const list = normalizeVariantList(arr);
      if (list.length > 0) options[label] = list;
    });
  }

  const reservedKeys = new Set(["sizes", "colors", "types", "options"]);
  Object.entries(v).forEach(([key, val]) => {
    if (!reservedKeys.has(key) && Array.isArray(val)) {
      const list = normalizeVariantList(val);
      if (list.length > 0) {
        const niceLabel = key.charAt(0).toUpperCase() + key.slice(1);
        options[niceLabel] = list;
      }
    }
  });

  return {
    sizes: normalizeVariantList(v.sizes),
    colors: normalizeVariantList(v.colors),
    types: normalizeVariantList(v.types),
    options,
  };
}

const MIKOA = [
  "Dar es Salaam", "Arusha", "Mwanza", "Dodoma", "Mbeya",
  "Morogoro", "Tanga", "Kilimanjaro (Moshi)", "Zanzibar",
  "Kigoma", "Tabora", "Iringa", "Ruvuma (Songea)", "Sumbawanga",
  "Mtwara", "Lindi", "Shinyanga", "Kagera (Bukoba)", "Mara (Musoma)"
];

const TRANSPORT_ROUTES = [
  { flag: "🇨🇳", name: "China → Dar es Salaam", days: "Siku 7 - 14 (Air Cargo)", progress: "75%" },
  { flag: "🇺🇸", name: "USA → Dar es Salaam", days: "Siku 10 - 14 (Express)", progress: "60%" },
  { flag: "🇦🇪", name: "Dubai → Dar es Salaam", days: "Siku 5 - 7 (Direct Flight)", progress: "90%" },
  { flag: "🚢", name: "China Meli → Tanzania", days: "Siku 25 - 35 (Heavy Cargo)", progress: "40%" },
  { flag: "🚌", name: "Kariakoo → Mikoani Kote", days: "Siku 1 (Mabasi / Express)", progress: "98%" },
];

const FURSA_ZA_ISHIKI = [
  { icon: "💰", title: "Kuwa Msambazaji", desc: "Sambaza link yako, pata commission kwa kila mauzo" },
  { icon: "🏪", title: "Anzisha Biashara", desc: "Anza biashara yako bila mtaji mkubwa" },
  { icon: "🏠", title: "Pambeza Nyumba", desc: "Bidhaa za kipekee za kuipendezesha nyumba yako" },
  { icon: "📈", title: "Kuza Biashara", desc: "Ongeza bidhaa mpya, kuza biashara uliyonayo" },
  { icon: "💡", title: "Ubunifu Mpya", desc: "Vifaa na mashine za kisasa kwa miradi yako" },
];

const LVR_BILLBOARD_SLIDES = [
  {
    type: "image",
    src: "https://fdqnykkjcuchmwtawgwa.supabase.co/storage/v1/object/sign/RVL/ChatGPT%20Image%20Aug%2027,%202026,%2001_48_50%20PM.png?token=eyJraWQiOiI3MjhhY2FhNS0zYzJiLTQ2M2MtYWFiMi0xOGFmMmEyNTA0ZWQiLCJhbGciOiJIUzI1NiJ9.eyJ1cmwiOiJSVkwvQ2hhdEdQVCBJbWFnZSBBdWcgMjcsIDIwMjYsIDAxXzQ4XzUwIFBNLnBuZyIsInNjb3BlIjoiZG93bmxvYWQiLCJpYXQiOjE3ODc4MjgwNDgsImV4cCI6MTgxOTM2NDA0OH0.mLJeqfr-EIlF2a5SCCts9emJrBVGzuRbigJcYqH7zTo",
  },
  {
    type: "image",
    src: "https://fdqnykkjcuchmwtawgwa.supabase.co/storage/v1/object/sign/RVL/ChatGPT%20Image%20Aug%2027,%202026,%2001_49_15%20PM.png?token=eyJraWQiOiI3MjhhY2FhNS0zYzJiLTQ2M2MtYWFiMi0xOGFmMmEyNTA0ZWQiLCJhbGciOiJIUzI1NiJ9.eyJ1cmwiOiJSVkwvQ2hhdEdQVCBJbWFnZSBBdWcgMjcsIDIwMjYsIDAxXzQ5XzE1IFBNLnBuZyIsInNjb3BlIjoiZG93bmxvYWQiLCJpYXQiOjE3ODc4MjgwNzksImV4cCI6MTgxOTM2NDA3OX0.EXl8fGupFEn1VijGdhwvUSw_02Vya2IM_U8eD-LblHA",
  },
  {
    type: "text",
    en: "LVR is more than streetwear — it's a mindset. Every piece represents confidence, individuality, and the courage to build your own path.",
    sw: "LVR si mavazi ya kawaida tu — ni mtazamo wa maisha. Kila kipande kinawakilisha ujasiri, upekee, na ushupavu wa kujijengea njia yako mwenyewe.",
    slogan: "KEEP MAKING. UNTIL WE WIN.",
    sloganSw: "ENDELEA KUTENGENEZA. MPAKA TUSHINDE.",
  },
  {
    type: "image",
    src: "https://fdqnykkjcuchmwtawgwa.supabase.co/storage/v1/object/sign/RVL/ChatGPT%20Image%20Aug%2027,%202026,%2001_53_03%20PM.png?token=eyJraWQiOiI3MjhhY2FhNS0zYzJiLTQ2M2MtYWFiMi0xOGFmMmEyNTA0ZWQiLCJhbGciOiJIUzI1NiJ9.eyJ1cmwiOiJSVkwvQ2hhdEdQVCBJbWFnZSBBdWcgMjcsIDIwMjYsIDAxXzUzXzAzIFBNLnBuZyIsInNjb3BlIjoiZG93bmxvYWQiLCJpYXQiOjE3ODc4MjgwOTYsImV4cCI6MTgxOTM2NDA5Nn0.MW04Wzi1GwN1uZIYBAKA2deXBRvmSZHd2hB5BRdSVEo",
  },
];

const LVR_WHATSAPP_MESSAGE = "Habari, nataka kuagiza bidhaa za LVR (Built Different) - t-shirt/cap.";

const SOCIAL_LINKS = {
  pinterest: "https://pin.it/PxxgDcZDk",
  instagram: "https://www.instagram.com/ishikidijitali?igsi=MWhibWk5Nzg0ZDNtcg%3D%3D&utm_source=qr",
  facebook: "https://www.facebook.com/share/1G4nPDXpyA/?mibextid=wwXIfr",
  tiktok: "https://www.tiktok.com/@lifestlyeservices?_r=1&_t=ZS-9943ipbBtPI",
  whatsapp: `https://wa.me/${WHATSAPP_NUMBER}`,
};

const CATEGORIES = [
  { id: "wote", label: "Vyote" },
  { id: "elektroniki", label: "Elektroniki" },
  { id: "vitu_vyote", label: "Zana & Mashine" },
  { id: "fashion", label: "Mavazi & Viatu" },
];

const SERVICE_CENTER_NUMBER = "0754282086";

const FAQ_ITEMS = [
  {
    q: "Ishi Kidijitali inafanya kazi vipi?",
    a: "Tunakuletea bidhaa mbalimbali kutoka China, USA, Dubai na hapa Dar es Salaam. Ukishaagiza, sisi ndio tunashughulikia utafutaji, ununuzi, na usafirishaji mpaka mkoa unapoishi.",
  },
  {
    q: "Ninanunuaje bidhaa?",
    a: "Chagua bidhaa Duka Kuu, bonyeza '+ Ongeza' kuweka kikapuni (chagua size/rangi/aina/uwezo kama zipo), kisha fungua kikapu chako, jaza taarifa zako, na bonyeza 'Tuma Oda Hii WhatsApp'. Au tumia 'Niagize Kitu' kwa bidhaa maalumu unayotafuta.",
  },
  {
    q: "Malipo yanafanyikaje?",
    a: `Unaweza kulipa kwa njia tatu kwenye oda: (1) Malipo Kamili sasa, (2) Kidogo kidogo (awamu), au (3) Baada ya mzigo kufika. Kwenye Niagize Kitu unachagua Cash au Mzigo Ukifika kupitia Lipa Namba/NBC au WhatsApp ${SERVICE_CENTER_NUMBER}.`,
  },
  {
    q: "Mzigo wangu utasafirishwaje?",
    a: "Njia ya usafiri (ndege, meli, au barabara) inategemea aina na uzito/ujazo wa mzigo wako. Mzigo mdogo/wa haraka mara nyingi hutumia ndege (air cargo), mzigo mkubwa/mzito hutumia meli (sea cargo) ambayo ni nafuu zaidi lakini inachukua muda mrefu. Tutakushauri njia bora zaidi kulingana na bidhaa uliyoagiza.",
  },
  {
    q: "Naweza kufuatilia mzigo wangu vipi?",
    a: "Bonyeza 'Fuatilia Mzigo 📦' kwenye menu, weka namba ya simu uliyotumia wakati wa oda, utaona hali ya oda yako papo hapo.",
  },
  {
    q: "Nawezaje kuwa Msambazaji na kupata commission?",
    a: "Bonyeza 'Jiunge Kama Msambazaji', jisajili kwa jina na namba ya simu, utapata link yako binafsi ya kusambaza. Mtu yeyote akinunua kupitia link yako, unapata commission moja kwa moja - kiwango hutofautiana kwa kila bidhaa.",
  },
  {
    q: "Nawasiliana nanyi vipi kwa msaada zaidi?",
    a: `Piga au WhatsApp Service Center yetu: ${SERVICE_CENTER_NUMBER}. Tuko tayari kukusaidia muda wowote kuhusu oda, malipo, au ufuatiliaji wa mzigo.`,
  },
];

function fmtTZS(n) {
  return (n || 0).toLocaleString("en-US") + " TZS";
}

function getProductImages(p) {
  if (!p?.image_url) return [];
  if (Array.isArray(p.image_url)) return p.image_url.filter(Boolean);
  return String(p.image_url)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function renderStars(count = 5) {
  const safe = Math.min(5, Math.max(1, Number(count) || 5));
  return "★".repeat(safe) + "☆".repeat(5 - safe);
}

const STATUS_PROGRESS = {
  pending: 5,
  inasindikwa: 15,
  imenunuliwa: 25,
  inasafirishwa_nje: 45,
  forodha_dsm: 60,
  imefika_dsm: 70,
  inasafirishwa_mkoani: 90,
  delivered: 100,
  cancelled: 0,
  inasafirishwa: 55,
  imefika_mkoani: 90,
};

function parseOrderItems(itemsRaw) {
  if (!itemsRaw) return [];
  try {
    const parsed = typeof itemsRaw === "string" ? JSON.parse(itemsRaw) : itemsRaw;
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function getOrderJourney(order, products) {
  const items = parseOrderItems(order.items);
  let origin = "Dar es Salaam";
  let isInternational = false;

  items.forEach((it) => {
    const prod = products.find((p) => p.name === it.name);
    if (prod?.origin && !/dar\s*es\s*salaam/i.test(prod.origin)) {
      isInternational = true;
      origin = prod.origin;
    }
  });

  const icon = isInternational ? (/china/i.test(origin) ? "🚢" : "✈️") : "🚌";
  const progress = STATUS_PROGRESS[order.status] ?? STATUS_PROGRESS.pending;

  const checkpoints = isInternational
    ? [
        { label: origin, at: 0 },
        { label: "Forodha DSM", at: 60 },
        { label: order.region || "Mkoani", at: 100 },
      ]
    : [
        { label: "Dar es Salaam", at: 0 },
        { label: order.region || "Mkoani", at: 100 },
      ];

  return {
    icon,
    progress,
    checkpoints,
    fromLabel: isInternational ? origin : "Dar es Salaam",
    midLabel: isInternational ? "Dar es Salaam" : null,
    toLabel: order.region || "Mkoani",
    isCancelled: order.status === "cancelled",
  };
}

function ReceiptPrinterPreview({ receipt, onDownload, whatsappUrl }) {
  const [visibleLines, setVisibleLines] = useState(0);

  const isNiagize = receipt?.type === "niagize";
  const totalAmount = isNiagize ? Number(receipt?.serviceFee || 0) : Number(receipt?.total || 0);
  const itemsCount = isNiagize
    ? Number(receipt?.qty || 1)
    : (receipt?.items || []).reduce((sum, it) => sum + (Number(it.qty) || 1), 0);

  const lines = (() => {
    if (!receipt) return [];
    if (isNiagize) {
      return [
        "====================================",
        "    ISHI KIDIJITALI — NIAGIZE SLIP   ",
        "     Sourcing & Logistics Desk      ",
        "====================================",
        `Aina   : ${receipt.tierLabel || "Agizo Maalum"}`,
        `Bidhaa : ${receipt.itemName || "-"}`,
        `Kutoka : ${receipt.origin || "-"}`,
        `Usafiri: ${receipt.shippingMode || "-"}`,
        `Malipo : ${receipt.paymentLabel || "Cash"}`,
        `Idadi  : ${receipt.qty || 1}`,
        `Mkoa   : ${receipt.mkoa || "-"}`,
        `Simu   : ${receipt.phone || "-"}`,
        ...(receipt.details ? [`Maelezo: ${receipt.details}`] : []),
        "------------------------------------",
        `SVC FEE: ${fmtTZS(receipt.serviceFee || 0)}`,
        "====================================",
        "  Bei ya bidhaa/nauli itathibitishwa ",
      ];
    }

    return [
      "====================================",
      "        ISHI KIDIJITALI (POS)       ",
      "     Lifestyle & Sourcing Service   ",
      "====================================",
      `Oda #: ${receipt.id || "MPYA"}`,
      `Mteja: ${receipt.customerName || "Mteja"}`,
      `Simu : ${receipt.customerPhone || "-"}`,
      `Eneo : ${receipt.customerMkoa || ""}${receipt.customerAddress ? ", " + receipt.customerAddress : ""}`,
      `Malipo: ${receipt.paymentLabel || "Malipo Kamili"}`,
      "------------------------------------",
      ...(receipt.items || []).map(
        (it) =>
          `${it.qty || 1}x ${it.name} -> ${fmtTZS((Number(it.price) || 0) * (it.qty || 1))}`
      ),
      "------------------------------------",
      `Bidhaa  : ${fmtTZS(receipt.subtotal)}`,
      `Usafiri : ${fmtTZS(receipt.shippingFee)}`,
      `JUMLA   : ${fmtTZS(receipt.total)}`,
      "====================================",
      "   Asante kwa kuchagua Ishi Kidijitali",
    ];
  })();

  useEffect(() => {
    if (!receipt) return;
    setVisibleLines(1);
    const interval = setInterval(() => {
      setVisibleLines((prev) => {
        if (prev >= lines.length) {
          clearInterval(interval);
          return prev;
        }
        return prev + 1;
      });
    }, 150);

    return () => clearInterval(interval);
  }, [receipt, lines.length]);

  if (!receipt) return null;

  const isPrinting = visibleLines < lines.length;
  const progressPercent = Math.min(100, Math.round((visibleLines / Math.max(1, lines.length)) * 100));

  return (
    <div className="w-full max-w-[295px] mx-auto mb-4 text-left select-none">
      {/* Kadi ya juu kama POS Printer Pop-up */}
      <div className="relative z-20 bg-gradient-to-r from-[#5B3DF5] via-[#6D4AFF] to-[#4628D8] text-white rounded-2xl p-3.5 shadow-xl border border-white/15">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-xs font-extrabold tracking-tight">
              {isNiagize ? "Niagize slip sent" : "Order / Sale complete"}
            </p>
            <p className="text-[10px] text-white/80 mt-0.5">
              {itemsCount} {itemsCount === 1 ? "item" : "items"} • {receipt.paymentShortLabel || receipt.paymentLabel || "POS"}
            </p>
          </div>
          <div className="text-right">
            <span className="text-xs sm:text-sm font-black tracking-tight block">
              {fmtTZS(totalAmount)}
            </span>
          </div>
        </div>

        <div className="mt-3 pt-2.5 border-t border-white/15 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`inline-block w-3.5 h-3.5 rounded-full border-2 border-white shrink-0 ${
                isPrinting ? "border-t-transparent animate-spin" : "bg-emerald-400 border-emerald-200"
              }`}
            />
            <span className="text-[11px] font-semibold truncate">
              {isPrinting ? "Printing the receipt..." : "Receipt printed"}
            </span>
          </div>

          {isPrinting ? (
            <button
              type="button"
              onClick={() => setVisibleLines(lines.length)}
              className="text-[10px] font-bold bg-white/15 hover:bg-white/25 px-2 py-0.5 rounded-md transition-colors shrink-0"
            >
              Haraka ({progressPercent}%)
            </button>
          ) : (
            <span className="text-[10px] font-extrabold bg-emerald-400/20 text-emerald-200 px-2 py-0.5 rounded-md shrink-0">
              TAYARI
            </span>
          )}
        </div>

        {/* Slot / mdomo wa printer unaotoa karatasi chini */}
        <div className="mt-3 h-2.5 w-full rounded-full bg-[#190F4A] shadow-inner border border-white/10" />
      </div>

      {/* Karatasi ya risiti inayoshuka kutoka ndani ya slot */}
      <div className="relative z-10 mx-2.5 -mt-1.5 bg-[#FAF8F2] shadow-2xl overflow-hidden pos-paper-unroll">
        <div
          className="px-3.5 pt-3 pb-2 font-mono text-[10px] leading-relaxed text-[#12182B] whitespace-pre-wrap break-words"
          style={{
            backgroundImage:
              "linear-gradient(to bottom, rgba(255,255,255,0.85), rgba(244,240,230,0.98))",
          }}
        >
          {lines.slice(0, visibleLines).join("\n")}
          {isPrinting && (
            <span className="inline-block w-1.5 h-3 bg-[#12182B] ml-0.5 align-middle animate-pulse" />
          )}
        </div>

        {/* Mstari wa print head unaovuta karatasi */}
        {isPrinting && (
          <div className="h-[2px] w-full bg-[#6D4AFF] shadow-[0_0_8px_#6D4AFF]" />
        )}

        {/* Barcode ya chini ya risiti */}
        {!isPrinting && (
          <div className="px-4 pt-2 pb-2.5 flex flex-col items-center border-t border-dashed border-gray-300">
            <div className="w-full h-6 bg-[repeating-linear-gradient(90deg,#12182B_0px,#12182B_2px,transparent_2px,transparent_4px,#12182B_4px,#12182B_5px,transparent_5px,transparent_8px,#12182B_8px,#12182B_11px,transparent_11px,transparent_13px)] opacity-85" />
            <span className="text-[8px] font-mono tracking-[0.25em] text-gray-500 mt-1">
              ISHI-KIDIJITALI-EFD
            </span>
          </div>
        )}

        {/* Kingo za msumeno wa karatasi iliyokatwa chini */}
        <div
          className="w-full h-2.5 bg-[#F7F3EA]"
          style={{
            backgroundImage:
              "linear-gradient(135deg, #FAF8F2 50%, transparent 50%), linear-gradient(225deg, #FAF8F2 50%, transparent 50%)",
            backgroundPosition: "bottom left, bottom left",
            backgroundSize: "10px 10px",
            backgroundRepeat: "repeat-x",
          }}
        />
      </div>

      {!isPrinting && (
        <div className="mt-3 space-y-2 receipt-pop">
          {onDownload && (
            <button
              type="button"
              onClick={() => onDownload(receipt)}
              className="w-full bg-[#E8A93B] hover:bg-[#d4962d] text-[#12182B] text-xs font-bold px-6 py-3 rounded-xl transition-all flex items-center justify-center gap-2 shadow"
            >
              📥 Pakua Risiti
            </button>
          )}
          {whatsappUrl && (
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noreferrer"
              className="w-full bg-[#25D366] hover:bg-[#1ea952] text-white text-xs font-bold px-6 py-2.5 rounded-xl transition-all flex items-center justify-center gap-2 shadow"
            >
              💬 Fungua WhatsApp
            </a>
          )}
        </div>
      )}

      <style jsx>{`
        @keyframes posPaperUnroll {
          from {
            max-height: 18px;
            opacity: 0.65;
          }
          to {
            max-height: 700px;
            opacity: 1;
          }
        }
        .pos-paper-unroll {
          animation: posPaperUnroll 1.8s ease-out forwards;
        }
        @keyframes receiptPop {
          from {
            opacity: 0;
            transform: translateY(6px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
        .receipt-pop {
          animation: receiptPop 0.35s ease-out;
        }
      `}</style>
    </div>
  );
}

function ProductCard({ product, reviews = [], onShare, onOpenModal }) {
  const images = getProductImages(product);
  const [imgIdx, setImgIdx] = useState(0);
  const touchStartX = useRef(null);

  const variants = getProductVariants(product);
  const hasVariants =
    variants.sizes.length > 0 ||
    variants.colors.length > 0 ||
    variants.types.length > 0 ||
    Object.keys(variants.options).length > 0;

  const oldPrice = getOriginalPrice(product, product.price);
  const reviewsCount = reviews.length;
  const avgRating =
    reviewsCount > 0
      ? (reviews.reduce((sum, r) => sum + (Number(r.rating) || 5), 0) / reviewsCount).toFixed(1)
      : null;

  function prevImg(e) {
    e.preventDefault();
    e.stopPropagation();
    setImgIdx((i) => (i - 1 + images.length) % images.length);
  }

  function nextImg(e) {
    e.preventDefault();
    e.stopPropagation();
    setImgIdx((i) => (i + 1) % images.length);
  }

  function onTouchStart(e) {
    touchStartX.current = e.touches[0].clientX;
  }

  function onTouchEnd(e) {
    if (touchStartX.current === null || images.length <= 1) return;
    const diff = e.changedTouches[0].clientX - touchStartX.current;
    if (Math.abs(diff) > 30) {
      if (diff < 0) setImgIdx((i) => (i + 1) % images.length);
      else setImgIdx((i - 1 + images.length) % images.length);
    }
    touchStartX.current = null;
  }

  return (
    <div className="bg-white border border-[#E4DFD2] rounded-2xl overflow-hidden flex flex-col shadow-sm hover:shadow-md transition-all">
      <div
        className="h-40 sm:h-52 bg-[#F0FAF8] relative flex items-center justify-center p-2 group select-none"
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
      >
        <span className="absolute top-2 left-2 sm:top-3 sm:left-3 bg-[#17A398] text-white text-[9px] sm:text-[10px] font-bold uppercase px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-full z-10">
          {product.origin || "DSM / China"}
        </span>

        {images.length > 1 && (
          <span className="absolute top-2 right-2 sm:top-3 sm:right-3 bg-black/55 text-white text-[9px] font-bold px-2 py-0.5 rounded-full z-10">
            📷 {imgIdx + 1}/{images.length}
          </span>
        )}

        <button
          type="button"
          onClick={() => onOpenModal(product)}
          className="w-full h-full flex items-center justify-center"
        >
          {images.length > 0 ? (
            <img
              src={images[imgIdx] || images[0]}
              alt={product.name}
              className="h-full object-contain transition-all duration-300"
            />
          ) : (
            <span className="text-4xl sm:text-5xl">{product.emoji || "📦"}</span>
          )}
        </button>

        {images.length > 1 && (
          <>
            <button
              type="button"
              onClick={prevImg}
              aria-label="Picha iliyopita"
              className="absolute left-1.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-black/45 hover:bg-black/70 text-white text-xs font-bold flex items-center justify-center z-10"
            >
              ‹
            </button>
            <button
              type="button"
              onClick={nextImg}
              aria-label="Picha inayofuata"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-black/45 hover:bg-black/70 text-white text-xs font-bold flex items-center justify-center z-10"
            >
              ›
            </button>
            <div className="absolute bottom-2 left-1/2 -translate-x-1/2 flex gap-1 z-10">
              {images.map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setImgIdx(idx);
                  }}
                  className={`h-1.5 rounded-full transition-all ${
                    idx === imgIdx ? "w-4 bg-[#17A398]" : "w-1.5 bg-black/25"
                  }`}
                />
              ))}
            </div>
          </>
        )}
      </div>

      <div className="p-3 sm:p-4 flex flex-col gap-2 flex-1">
        <button
          type="button"
          onClick={() => onOpenModal(product)}
          className="text-left"
        >
          <h3 className="text-xs sm:text-sm font-bold text-[#12182B] line-clamp-1">{product.name}</h3>
        </button>
        <p className="text-[11px] sm:text-xs text-[#6B7280] line-clamp-2 leading-relaxed">{product.description}</p>

        <button
          type="button"
          onClick={() => onOpenModal(product)}
          className="flex items-center gap-1.5 text-[10px] sm:text-[11px] text-left hover:underline"
        >
          {reviewsCount > 0 ? (
            <>
              <span className="text-[#E8A93B]">{renderStars(Math.round(Number(avgRating)))}</span>
              <span className="font-bold text-[#12182B]">{avgRating}</span>
              <span className="text-gray-500">({reviewsCount} {reviewsCount === 1 ? "review" : "reviews"})</span>
            </>
          ) : (
            <span className="text-gray-400">☆ Bado hakuna review • Andika maoni</span>
          )}
        </button>

        <div className="flex flex-wrap items-center gap-1.5">
          {Number(product.sold_count) > 0 && (
            <span className="text-[9px] sm:text-[10px] text-[#E8A93B] font-bold">
              🔥 {product.sold_count} wameshanunua
            </span>
          )}
          {hasVariants && (
            <span className="text-[9px] bg-[#12182B]/10 text-[#12182B] font-bold px-2 py-0.5 rounded-full">
              Chaguo tofauti zipo
            </span>
          )}
        </div>

        <div className="mt-auto pt-2 border-t border-gray-100 flex items-center justify-between gap-2 flex-wrap">
          <div>
            {oldPrice && (
              <span className="block text-[10px] sm:text-[11px] text-gray-400 line-through font-medium">
                {fmtTZS(oldPrice)}
              </span>
            )}
            <span className="block font-extrabold text-[#12182B] text-sm sm:text-base">{fmtTZS(product.price)}</span>
            <span className="text-[9px] sm:text-[10px] text-green-600 font-bold">✓ Pay on Delivery</span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onShare(product)}
              title="Sambaza Bidhaa"
              className="bg-gray-100 hover:bg-gray-200 text-[#12182B] text-[11px] font-bold px-2 py-2 rounded-xl transition-colors"
            >
              📤
            </button>
            <button
              type="button"
              onClick={() => onOpenModal(product)}
              className="bg-[#12182B] hover:bg-[#17A398] text-white text-[11px] sm:text-xs font-bold px-2.5 py-2 sm:px-3 rounded-xl transition-colors"
            >
              Angalia / Chagua
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function Home() {
  const cartContext = useCart();
  const cart = cartContext?.cart || [];
  const addToCart = cartContext?.addToCart;
  const removeFromCart = cartContext?.removeFromCart;
  const updateQty = cartContext?.updateQty;
  const clearCart = cartContext?.clearCart;

  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);

  const [reviewsByProduct, setReviewsByProduct] = useState({});
  const [reviewerName, setReviewerName] = useState("");
  const [reviewerRating, setReviewerRating] = useState(5);
  const [reviewerComment, setReviewerComment] = useState("");
  const [reviewSubmitting, setReviewSubmitting] = useState(false);
  const [reviewFeedback, setReviewFeedback] = useState("");

  const [showCartDrawer, setShowCartDrawer] = useState(false);
  const [showTrackingModal, setShowTrackingModal] = useState(false);
  const [showCustomOrderModal, setShowCustomOrderModal] = useState(false);
  const [showMobileMenu, setShowMobileMenu] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [copiedProductId, setCopiedProductId] = useState(null);

  const [customItemTier, setCustomItemTier] = useState("vidogo");
  const [customItemName, setCustomItemName] = useState("");
  const [customItemDetails, setCustomItemDetails] = useState("");
  const [customItemOrigin, setCustomItemOrigin] = useState("China / Nje ya Nchi");
  const [customItemShippingMode, setCustomItemShippingMode] = useState("Ndege / Express (Haraka)");
  const [customItemPaymentMode, setCustomItemPaymentMode] = useState("cash");
  const [customItemQty, setCustomItemQty] = useState(1);
  const [customItemMkoa, setCustomItemMkoa] = useState("Dar es Salaam");
  const [customItemPhone, setCustomItemPhone] = useState("");
  const [customOrderSubmittedSlip, setCustomOrderSubmittedSlip] = useState(null);

  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerMkoa, setCustomerMkoa] = useState("Dar es Salaam");
  const [customerAddress, setCustomerAddress] = useState("");
  const [checkoutPaymentMode, setCheckoutPaymentMode] = useState("full");

  const [selectedSize, setSelectedSize] = useState("");
  const [selectedColor, setSelectedColor] = useState("");
  const [selectedType, setSelectedType] = useState("");
  const [selectedOptions, setSelectedOptions] = useState({});
  const [modalQty, setModalQty] = useState(1);
  const [modalGalleryIdx, setModalGalleryIdx] = useState(0);
  const [modalAutoSlidePaused, setModalAutoSlidePaused] = useState(false);

  const [routeIdx, setRouteIdx] = useState(0);
  const [fursaIdx, setFursaIdx] = useState(0);
  const [billboardIdx, setBillboardIdx] = useState(0);
  const [category, setCategory] = useState("wote");
  const [openFaqIdx, setOpenFaqIdx] = useState(0);

  const [justAddedToCart, setJustAddedToCart] = useState(false);

  const swipeStartX = useRef(null);
  const modalPauseTimeoutRef = useRef(null);

  function pauseModalAutoSlideBriefly() {
    setModalAutoSlidePaused(true);
    if (modalPauseTimeoutRef.current) clearTimeout(modalPauseTimeoutRef.current);
    modalPauseTimeoutRef.current = setTimeout(() => {
      setModalAutoSlidePaused(false);
    }, 7000);
  }

  function handleSwipeStart(e) {
    swipeStartX.current = e.touches ? e.touches[0].clientX : e.clientX;
    pauseModalAutoSlideBriefly();
  }

  function handleSwipeEnd(e, length, idx, setIdx) {
    if (swipeStartX.current === null || length <= 1) return;
    const endX = e.changedTouches ? e.changedTouches[0].clientX : e.clientX;
    const diff = endX - swipeStartX.current;
    if (Math.abs(diff) > 35) {
      if (diff < 0) setIdx((idx + 1) % length);
      else setIdx((idx - 1 + length) % length);
    }
    swipeStartX.current = null;
  }

  const [trackingInput, setTrackingInput] = useState("");
  const [trackingResults, setTrackingResults] = useState(null);
  const [trackingError, setTrackingError] = useState("");
  const [trackingLoading, setTrackingLoading] = useState(false);

  const [distributorInfo, setDistributorInfo] = useState({
    code: "",
    accountName: "",
    source: "",
  });
  const [includeRefOnShare, setIncludeRefOnShare] = useState(true);

  const [checkoutStatus, setCheckoutStatus] = useState("idle");
  const [lastOrder, setLastOrder] = useState(null);

  function getEffectiveDisplayPrice(product) {
    const v = getProductVariants(product);
    const allChoices = [
      ...v.sizes,
      ...v.colors,
      ...v.types,
      ...Object.values(v.options).flat(),
    ];
    const priced = allChoices.find((c) => c?.price !== null && c?.price !== undefined);
    return priced ? priced.price : product.price;
  }

  function refreshDistributorInfo() {
    const info = detectDistributorAccount();
    setDistributorInfo(info);
    return info;
  }

  async function loadReviews() {
    if (!supabase) return;
    const grouped = {};

    try {
      const { data: revData, error: revErr } = await supabase
        .from("reviews")
        .select("*")
        .order("created_at", { ascending: false });

      if (!revErr && Array.isArray(revData)) {
        revData.forEach((rev) => {
          const pid = rev.product_id ?? rev.productId ?? rev.item_id;
          if (pid === null || pid === undefined) return;
          const key = String(pid);
          if (!grouped[key]) grouped[key] = [];
          grouped[key].push({
            id: rev.id,
            product_id: pid,
            reviewer_name: rev.customer_name || rev.reviewer_name || rev.name || "Mteja",
            rating: Number(rev.rating || 5),
            comment: rev.comment || rev.review || rev.message || "",
            created_at: rev.created_at,
          });
        });
      }
    } catch {
      // ignore
    }

    setReviewsByProduct(grouped);
  }

  async function handleSubmitReview(e) {
    e.preventDefault();
    if (!selectedProduct || !reviewerComment.trim() || reviewSubmitting) return;

    setReviewSubmitting(true);
    setReviewFeedback("");

    const cleanName = reviewerName.trim() || "Mteja";
    const cleanComment = reviewerComment.trim();
    const cleanRating = Math.min(5, Math.max(1, Number(reviewerRating) || 5));
    const prodKey = String(selectedProduct.id);
    const numericProductId = /^\d+$/.test(String(selectedProduct.id))
      ? Number(selectedProduct.id)
      : String(selectedProduct.id);

    const localEntry = {
      id: `local-${Date.now()}`,
      product_id: selectedProduct.id,
      reviewer_name: cleanName,
      rating: cleanRating,
      comment: cleanComment,
      created_at: new Date().toISOString(),
    };

    try {
      if (supabase) {
        const { data, error } = await supabase
          .from("reviews")
          .insert([
            {
              product_id: numericProductId,
              customer_name: cleanName,
              rating: cleanRating,
              comment: cleanComment,
            },
          ])
          .select()
          .single();

        if (error) throw error;

        const saved = {
          id: data?.id || localEntry.id,
          product_id: data?.product_id ?? selectedProduct.id,
          reviewer_name: data?.customer_name || cleanName,
          rating: Number(data?.rating || cleanRating),
          comment: data?.comment || cleanComment,
          created_at: data?.created_at || localEntry.created_at,
        };

        setReviewsByProduct((prev) => ({
          ...prev,
          [prodKey]: [saved, ...(prev[prodKey] || [])],
        }));
        setReviewerComment("");
        setReviewFeedback("Asante! Review/comment yako imehifadhiwa.");
      } else {
        setReviewsByProduct((prev) => ({
          ...prev,
          [prodKey]: [localEntry, ...(prev[prodKey] || [])],
        }));
        setReviewerComment("");
        setReviewFeedback("Asante! Review/comment yako imeongezwa.");
      }
    } catch (err) {
      console.error("Review insert error:", err);
      setReviewsByProduct((prev) => ({
        ...prev,
        [prodKey]: [localEntry, ...(prev[prodKey] || [])],
      }));
      setReviewerComment("");
      setReviewFeedback("Imeshindwa kuhifadhi Supabase; angalia RLS/permissions za table reviews.");
    } finally {
      setReviewSubmitting(false);
    }
  }

  function buildProductShareData(product, withRef = includeRefOnShare) {
    const origin =
      typeof window !== "undefined" && window.location.origin.startsWith("http")
        ? window.location.origin
        : SITE_URL;
    const info = refreshDistributorInfo();
    const refCode = info.code;

    const url = new URL(`${origin}/product/${product.id}`);
    if (withRef && refCode) {
      url.searchParams.set("ref", refCode);
    }

    const displayPrice = getEffectiveDisplayPrice(product);
    const oldPrice = getOriginalPrice(product, displayPrice);
    const productUrl = url.toString();
    const shareText =
      `🔥 *${product.name}*\n` +
      (oldPrice ? `~Bei ya Awali: ${fmtTZS(oldPrice)}~\n` : "") +
      `💰 Bei: *${fmtTZS(displayPrice)}*\n` +
      (withRef && refCode
        ? `🤝 Msambazaji: *${info.accountName || refCode}* (${refCode})\n`
        : "") +
      `✅ Agiza sasa kupitia Ishi Kidijitali:\n${productUrl}`;

    return { productUrl, shareText, displayPrice, info };
  }

  function handleShareWhatsApp(product) {
    const { shareText } = buildProductShareData(product);
    window.open(
      `https://wa.me/?text=${encodeURIComponent(shareText)}`,
      "_blank",
      "noopener,noreferrer"
    );
  }

  async function handleShareDevice(product) {
    const { productUrl, shareText, displayPrice } = buildProductShareData(product);
    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({
          title: `${product.name} — ${fmtTZS(displayPrice)}`,
          text: shareText,
          url: productUrl,
        });
        return;
      } catch {
        // Fallback kwenda WhatsApp
      }
    }
    handleShareWhatsApp(product);
  }

  async function handleCopyLink(product) {
    const { productUrl } = buildProductShareData(product);
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      await navigator.clipboard.writeText(productUrl);
      setCopiedProductId(product.id);
      setTimeout(() => setCopiedProductId(null), 2500);
    }
  }

  function handleClearSavedRef() {
    setDistributorInfo({ code: "", accountName: "", source: "" });
    if (typeof window !== "undefined") {
      [
        "ishiki_ref_code",
        "ishiki_distributor_code",
        "distributor_code",
        "referral_code",
        "ref_code",
        "msambazaji_code",
        "ishiki_distributor_name",
        "distributor_name",
        "msambazaji_name",
        "ishiki_active_distributor",
        "ishiki_distributor_user",
        "ishiki_distributor",
        "distributor_account",
        "distributor_session",
        "current_distributor",
        "msambazaji_account",
      ].forEach((k) => localStorage.removeItem(k));
    }
  }

  function openCustomOrderModal() {
    setCustomOrderSubmittedSlip(null);
    setShowCustomOrderModal(true);
  }

  function closeCustomOrderModal() {
    setShowCustomOrderModal(false);
    setCustomOrderSubmittedSlip(null);
  }

  async function handleCustomOrderSubmit(e) {
    e.preventDefault();
    const qtyNum = Math.max(1, Number(customItemQty) || 1);
    const selectedTierObj = NIAGIZE_TIERS.find((t) => t.id === customItemTier) || NIAGIZE_TIERS[0];
    const selectedPaymentObj =
      NIAGIZE_PAYMENT_OPTIONS.find((p) => p.id === customItemPaymentMode) || NIAGIZE_PAYMENT_OPTIONS[0];
    const info = refreshDistributorInfo();

    let insertedReq = null;
    if (supabase) {
      try {
        const { data } = await supabase
          .from("custom_requests")
          .insert([
            {
              customer_name: customItemName || "Mteja Niagize",
              customer_phone: customItemPhone,
              region: customItemMkoa,
              sourcing_type: customItemOrigin || "Agizo Maalum",
              tier_id: selectedTierObj.id,
              tier_label: selectedTierObj.label,
              item_name: customItemName,
              origin: customItemOrigin,
              shipping_mode: customItemShippingMode,
              payment_mode: selectedPaymentObj.id,
              payment_label: selectedPaymentObj.shortLabel,
              qty: qtyNum,
              details: customItemDetails || null,
              product_details: customItemDetails || customItemName || "Agizo maalum la Niagize",
              service_fee: Number(selectedTierObj.fee) || 0,
              status: "pending",
            },
          ])
          .select()
          .single();
        insertedReq = data;
      } catch (err) {
        console.error("Custom request save error:", err);
      }
    }

    let msg = "🛍️ *OMBI LA NIAGIZE KITU (ISHI KIDIJITALI)*\n\n";
    msg += `📂 *Aina ya Agizo:* ${selectedTierObj.label}\n`;
    msg += `📦 *Bidhaa / Kifaa:* ${customItemName}\n`;
    msg += `🌍 *Inapotoka:* ${customItemOrigin}\n`;
    msg += `🚢 *Njia ya Usafiri:* ${customItemShippingMode}\n`;
    msg += `💳 *Utaratibu wa Malipo:* ${selectedPaymentObj.label}\n`;
    msg += `🔢 *Idadi (Qty):* ${qtyNum}\n`;
    if (customItemDetails) msg += `📝 *Maelezo / Watt / Volt / Size / Link:* ${customItemDetails}\n`;
    msg += `🛠️ *Ada ya Huduma (Service Fee):* ${fmtTZS(selectedTierObj.fee)}\n`;
    msg += `📍 *Mkoa:* ${customItemMkoa}\n`;
    msg += `📞 *Simu ya Mteja:* ${customItemPhone}\n`;
    if (info.code && includeRefOnShare) {
      msg += `🔗 *Msambazaji:* ${info.accountName || info.code} (${info.code})\n`;
    }
    msg += "\nTafadhali nithibitishie bei ya bidhaa, usafiri, na utaratibu wa kuanza kuagiza.";

    const waUrl = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(msg)}`;
    window.open(waUrl, "_blank", "noopener,noreferrer");

    setCustomOrderSubmittedSlip({
      type: "niagize",
      id: insertedReq?.id || null,
      date: insertedReq?.created_at || new Date().toISOString(),
      tierLabel: selectedTierObj.label,
      itemName: customItemName,
      origin: customItemOrigin,
      shippingMode: customItemShippingMode,
      paymentMode: selectedPaymentObj.id,
      paymentLabel: selectedPaymentObj.label,
      paymentShortLabel: selectedPaymentObj.shortLabel,
      qty: qtyNum,
      mkoa: customItemMkoa,
      phone: customItemPhone,
      details: customItemDetails || "",
      serviceFee: Number(selectedTierObj.fee) || 0,
      customerName: customItemName || "Mteja Niagize",
      customerPhone: customItemPhone,
      customerMkoa: customItemMkoa,
      customerAddress: `${customItemShippingMode} (${selectedPaymentObj.shortLabel})`,
      items: [
        {
          name: `${customItemName} (${selectedTierObj.label})`,
          qty: qtyNum,
          price: Number(selectedTierObj.fee) || 0,
        },
      ],
      subtotal: Number(selectedTierObj.fee) || 0,
      shippingFee: 0,
      total: Number(selectedTierObj.fee) || 0,
      whatsappUrl: waUrl,
    });

    setCustomItemName("");
    setCustomItemDetails("");
    setCustomItemQty(1);
    setCustomItemPhone("");
  }

  useEffect(() => {
    if (typeof window !== "undefined") {
      refreshDistributorInfo();
      const params = new URLSearchParams(window.location.search);
      if (params.get("cart") === "1") {
        setShowCartDrawer(true);
      }
    }
    loadReviews();
  }, []);

  useEffect(() => {
    async function loadProducts() {
      if (supabase) {
        const { data } = await supabase.from("products").select("*").order("id", { ascending: true });
        setProducts(data || []);
      }
      setLoading(false);
    }
    loadProducts();
  }, []);

  useEffect(() => {
    const t = setInterval(() => {
      setRouteIdx((i) => (i + 1) % TRANSPORT_ROUTES.length);
    }, 3000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    const t = setInterval(() => {
      setFursaIdx((i) => (i + 1) % FURSA_ZA_ISHIKI.length);
    }, 2800);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    const t = setInterval(() => {
      setBillboardIdx((i) => (i + 1) % LVR_BILLBOARD_SLIDES.length);
    }, 4000);
    return () => clearInterval(t);
  }, []);

  const modalImagesForEffect = selectedProduct ? getProductImages(selectedProduct) : [];
  useEffect(() => {
    if (!selectedProduct || modalImagesForEffect.length <= 1 || modalAutoSlidePaused) return;
    const t = setInterval(() => {
      setModalGalleryIdx((i) => (i + 1) % modalImagesForEffect.length);
    }, 3500);
    return () => clearInterval(t);
  }, [selectedProduct, modalImagesForEffect.length, modalAutoSlidePaused]);

  const handleOpenProductModal = (product) => {
    refreshDistributorInfo();
    setSelectedProduct(product);
    const { sizes, colors, types, options } = getProductVariants(product);
    setSelectedSize(sizes[0]?.name || "");
    setSelectedColor(colors[0]?.name || "");
    setSelectedType(types[0]?.name || "");
    const initialOptions = {};
    Object.entries(options).forEach(([label, list]) => {
      initialOptions[label] = list[0]?.name || "";
    });
    setSelectedOptions(initialOptions);
    setModalQty(1);
    setModalGalleryIdx(0);
    setModalAutoSlidePaused(false);
    setJustAddedToCart(false);
    setReviewFeedback("");
  };

  const buildModalCartItem = () => {
    if (!selectedProduct) return null;
    const { sizes, colors, types, options } = getProductVariants(selectedProduct);
    const sizeObj = sizes.find((s) => s.name === selectedSize);
    const colorObj = colors.find((c) => c.name === selectedColor);
    const typeObj = types.find((t) => t.name === selectedType);
    const selectedOptionObjs = Object.entries(options).map(([label, list]) =>
      list.find((o) => o.name === selectedOptions[label])
    );
    const candidates = [...selectedOptionObjs, colorObj, typeObj, sizeObj];
    const effectivePrice =
      candidates.find((c) => c?.price !== null && c?.price !== undefined)?.price ?? selectedProduct.price;
    const effectiveImage = candidates.find((c) => c?.image)?.image ?? null;
    const effectiveShippingFee =
      candidates.find((c) => c?.shipping_fee !== null && c?.shipping_fee !== undefined)?.shipping_fee ??
      selectedProduct.shipping_fee;

    return {
      ...selectedProduct,
      price: effectivePrice,
      basePrice: selectedProduct.price,
      shipping_fee: effectiveShippingFee,
      selectedSize,
      selectedColor,
      selectedType,
      selectedOptions: { ...selectedOptions },
      variantImage: effectiveImage,
      qty: Math.max(1, Number(modalQty) || 1),
    };
  };

  const handleAddToCartWithOptions = () => {
    const itemWithOptions = buildModalCartItem();
    if (!itemWithOptions) return;
    if (addToCart) addToCart(itemWithOptions);
    setJustAddedToCart(true);
  };

  const handleBuyNowFromModal = () => {
    const itemWithOptions = buildModalCartItem();
    if (!itemWithOptions) return;
    if (addToCart) addToCart(itemWithOptions);
    setSelectedProduct(null);
    setJustAddedToCart(false);
    setCheckoutStatus("idle");
    setShowCartDrawer(true);
  };

  const handleContinueShopping = () => {
    setSelectedProduct(null);
    setJustAddedToCart(false);
  };

  const handleGoToCartFromModal = () => {
    setSelectedProduct(null);
    setJustAddedToCart(false);
    setCheckoutStatus("idle");
    setShowCartDrawer(true);
  };

  const handleQtyChange = (identifier, change) => {
    const currentItem = cart.find(
      (i) => (i.cartItemId || i.id) === identifier
    );
    if (!currentItem) return;

    const newQty = (currentItem.qty || 1) + change;

    if (updateQty) {
      updateQty(identifier, newQty);
    } else if (newQty <= 0 && removeFromCart) {
      removeFromCart(identifier);
    }
  };

  const handleWhatsAppCheckout = async (e) => {
    e.preventDefault();
    if (cart.length === 0 || checkoutStatus === "submitting") return;

    setCheckoutStatus("submitting");
    const info = refreshDistributorInfo();
    const refCode = info.code;
    const selectedPaymentObj =
      CHECKOUT_PAYMENT_OPTIONS.find((p) => p.id === checkoutPaymentMode) || CHECKOUT_PAYMENT_OPTIONS[0];

    let subtotal = 0;
    let totalCommission = 0;
    cart.forEach((item) => {
      const lineTotal = (item.price || 0) * (item.qty || 1);
      subtotal += lineTotal;
      if (refCode) {
        totalCommission += lineTotal * getProductCommissionRate(item);
      }
    });

    let shippingFee = 0;
    cart.forEach((item) => {
      const perUnitShipping = Number(item.shipping_fee) || 0;
      shippingFee += perUnitShipping * (item.qty || 1);
    });

    const total = subtotal + shippingFee;

    const itemsSummary = JSON.stringify(
      cart.map((item) => ({
        name: item.name,
        qty: item.qty || 1,
        price: item.price,
        shipping_fee: Number(item.shipping_fee) || 0,
        size: item.selectedSize || null,
        color: item.selectedColor || null,
        type: item.selectedType || null,
        options: item.selectedOptions || null,
      }))
    );

    let orderInsertError = null;
    let insertedOrder = null;
    try {
      if (supabase) {
        const { data, error } = await supabase
          .from("orders")
          .insert([
            {
              customer_name: customerName,
              customer_phone: customerPhone,
              region: `${customerMkoa}${customerAddress ? " - " + customerAddress : ""}`,
              items: itemsSummary,
              subtotal: subtotal,
              shipping_fee: shippingFee,
              total: total,
              payment_mode: selectedPaymentObj.id,
              payment_label: selectedPaymentObj.shortLabel,
              ref_code: refCode || null,
              commission_total: refCode ? Math.round(totalCommission) : 0,
              status: "pending",
            }
          ])
          .select()
          .single();
        if (error) orderInsertError = error;
        insertedOrder = data;
      }
    } catch (err) {
      orderInsertError = err;
    }

    if (orderInsertError) {
      console.error("Supabase order error:", orderInsertError);
      alert("Kuna tatizo la kuhifadhi oda Supabase (ingawa WhatsApp itafunguka). Tafadhali mwambie msimamizi: " + (orderInsertError.message || "unknown error"));
    }

    setLastOrder({
      type: "order",
      id: insertedOrder?.id || null,
      date: insertedOrder?.created_at || new Date().toISOString(),
      customerName,
      customerPhone,
      customerMkoa,
      customerAddress,
      paymentMode: selectedPaymentObj.id,
      paymentLabel: selectedPaymentObj.label,
      paymentShortLabel: selectedPaymentObj.shortLabel,
      items: cart.map((item) => ({
        name: item.name,
        qty: item.qty || 1,
        price: item.price,
        selectedSize: item.selectedSize || null,
        selectedColor: item.selectedColor || null,
        selectedType: item.selectedType || null,
        selectedOptions: item.selectedOptions || null,
      })),
      subtotal,
      shippingFee,
      total,
    });

    let message = "📦 *ODA MPYA KUTOKA WEBSITE (ISHI KIDIJITALI)*\n\n";
    message += `👤 *Mteja:* ${customerName || "Bila Jina"}\n`;
    message += `📞 *Simu:* ${customerPhone || "Haijawekwa"}\n`;
    message += `📍 *Mkoa:* ${customerMkoa}\n`;
    message += `🏠 *Eneo/Mtaa:* ${customerAddress || "Haikutajwa"}\n`;
    message += `💳 *Utaratibu wa Malipo:* ${selectedPaymentObj.label}\n`;
    if (refCode) {
      message += `🔗 *Msambazaji:* ${info.accountName || refCode} (${refCode})\n`;
    }
    message += "\n📋 *ORODHA YA BIDHAA:*\n";

    cart.forEach((item, index) => {
      const itemQty = item.qty || 1;
      const itemTotal = item.price * itemQty;
      const itemShipping = (Number(item.shipping_fee) || 0) * itemQty;
      message += `${index + 1}. *${item.name}*\n`;
      if (item.selectedSize) message += `   • Size: ${item.selectedSize}\n`;
      if (item.selectedColor) message += `   • Rangi: ${item.selectedColor}\n`;
      if (item.selectedType) message += `   • Aina/Uwezo: ${item.selectedType}\n`;
      if (item.selectedOptions) {
        Object.entries(item.selectedOptions).forEach(([label, val]) => {
          if (val) message += `   • ${label}: ${val}\n`;
        });
      }
      message += `   • Idadi: ${itemQty} x ${fmtTZS(item.price)} = ${fmtTZS(itemTotal)}\n`;
      if (itemShipping > 0) message += `   • Usafiri: ${fmtTZS(itemShipping)}\n`;
      message += "\n";
    });

    message += `💰 *Bei ya Bidhaa:* ${fmtTZS(subtotal)}\n`;
    message += `🚚 *Gharama ya Usafiri:* ${shippingFee > 0 ? fmtTZS(shippingFee) : "0 TZS (Bure / Itathibitishwa)"}\n`;
    message += `💵 *JUMLA KUU:* ${fmtTZS(total)}\n\n`;
    message += "Tafadhali nithibitishie oda hii na kunipatia maelekezo ya kumalizia!";

    window.open(`https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`, "_blank");

    if (clearCart) clearCart();
    setCheckoutStatus("success");
  };

  const closeCheckoutSuccess = () => {
    setShowCartDrawer(false);
    setCheckoutStatus("idle");
    setCustomerName("");
    setCustomerPhone("");
    setCustomerAddress("");
  };

  const handleTrackOrder = async (e) => {
    e.preventDefault();
    const query = trackingInput.trim();
    if (!query) return;

    setTrackingLoading(true);
    setTrackingError("");
    setTrackingResults(null);

    try {
      let data = null;
      let error = null;

      if (/^\d+$/.test(query) && query.length <= 6) {
        const res = await supabase.from("orders").select("*").eq("id", query);
        data = res.data;
        error = res.error;
      }

      if (!data || data.length === 0) {
        const cleanPhone = query.replace(/\s+/g, "");
        const res = await supabase
          .from("orders")
          .select("*")
          .ilike("customer_phone", `%${cleanPhone}%`)
          .order("created_at", { ascending: false });
        data = res.data;
        error = res.error;
      }

      if (error) throw error;

      if (!data || data.length === 0) {
        setTrackingError("Hatujapata oda yoyote yenye namba hiyo. Hakikisha umeandika namba ya simu uliyotumia wakati wa oda.");
      } else {
        setTrackingResults(data);
      }
    } catch (err) {
      console.error("Tracking error:", err);
      setTrackingError("Imeshindwa kutafuta oda. Tafadhali jaribu tena au wasiliana nasi WhatsApp.");
    } finally {
      setTrackingLoading(false);
    }
  };

  const closeTrackingModal = () => {
    setShowTrackingModal(false);
    setTrackingInput("");
    setTrackingResults(null);
    setTrackingError("");
  };

  const cartCount = cart ? cart.reduce((s, i) => s + (i.qty || 1), 0) : 0;
  const cartSubtotal = cart ? cart.reduce((s, i) => s + (i.price || 0) * (i.qty || 1), 0) : 0;
  const cartShippingTotal = cart
    ? cart.reduce((s, i) => s + (Number(i.shipping_fee) || 0) * (i.qty || 1), 0)
    : 0;
  const cartGrandTotal = cartSubtotal + cartShippingTotal;

  const filteredProducts = products.filter((p) => {
    if (category === "wote") return true;
    const pc = (p.category || "").toString().trim().toLowerCase();
    return pc === category.toLowerCase();
  });
  const currentRoute = TRANSPORT_ROUTES[routeIdx];
  const currentFursa = FURSA_ZA_ISHIKI[fursaIdx];

  const modalImages = selectedProduct ? getProductImages(selectedProduct) : [];
  const modalVariants = selectedProduct ? getProductVariants(selectedProduct) : { sizes: [], colors: [], types: [], options: {} };
  const activeProductReviews = selectedProduct ? reviewsByProduct[String(selectedProduct.id)] || [] : [];

  return (
    <main className="bg-[#F7F3EA] min-h-screen relative text-[#12182B]">
      {/* NAVBAR */}
      <header className="sticky top-0 z-40 bg-[#12182B] text-white shadow-md">
        <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2">
            <span className="bg-[#E5383B] text-black font-extrabold text-sm px-2 py-0.5 rounded">Ishi</span>
            <div className="flex flex-col leading-none">
              <span className="text-base font-bold tracking-tight">Kidijitali</span>
              <span className="text-[8px] text-white/50 tracking-widest uppercase">Lifestyle Service</span>
            </div>
          </Link>

          <nav className="hidden md:flex items-center gap-6 text-xs font-semibold text-white/80">
            <Link href="#duka" className="hover:text-white transition-colors">Duka</Link>
            <a href="#kuhusu" className="hover:text-white transition-colors">Kuhusu Sisi</a>
            <button onClick={openCustomOrderModal} className="hover:text-[#E8A93B] transition-colors">Niagize Kitu 🛍️</button>
            <button onClick={() => setShowTrackingModal(true)} className="hover:text-white transition-colors">Fuatilia Mzigo 📦</button>
            <a href="#uwekezaji" className="hover:text-white transition-colors">Wekeza / Lipa Namba 💰</a>
            <a href="#maswali" className="hover:text-white transition-colors">Maswali 💬</a>
            <Link href="/wasambazaji" className="hover:text-[#17A398] text-[#E8A93B] font-bold transition-colors">Wasambazaji 🤝</Link>
          </nav>

          <div className="flex items-center gap-2">
            <button onClick={() => { setCheckoutStatus("idle"); setShowCartDrawer(true); }} className="bg-[#17A398] hover:bg-[#13847b] text-white px-4 py-1.5 rounded-full text-xs font-bold transition-all shadow flex items-center gap-2">
              <span>🛒 Kikapu</span>
              <span className="bg-white text-[#12182B] px-2 py-0.2 rounded-full text-[10px] font-extrabold">{cartCount}</span>
            </button>
            <button
              onClick={() => setShowMobileMenu((v) => !v)}
              className="md:hidden w-8 h-8 flex items-center justify-center rounded-lg bg-white/10 text-white"
              aria-label="Menu"
            >
              {showMobileMenu ? "✕" : "☰"}
            </button>
          </div>
        </div>

        {showMobileMenu && (
          <div className="md:hidden bg-[#12182B] border-t border-white/10 px-4 py-3 flex flex-col gap-3 text-xs font-semibold text-white/80">
            <a href="#duka" onClick={() => setShowMobileMenu(false)} className="py-1">Duka</a>
            <a href="#kuhusu" onClick={() => setShowMobileMenu(false)} className="py-1">Kuhusu Sisi</a>
            <button
              onClick={() => { openCustomOrderModal(); setShowMobileMenu(false); }}
              className="py-1 text-left text-[#E8A93B]"
            >
              Niagize Kitu 🛍️
            </button>
            <button
              onClick={() => { setShowTrackingModal(true); setShowMobileMenu(false); }}
              className="py-1 text-left"
            >
              Fuatilia Mzigo 📦
            </button>
            <a href="#uwekezaji" onClick={() => setShowMobileMenu(false)} className="py-1">Wekeza / Lipa Namba 💰</a>
            <a href="#maswali" onClick={() => setShowMobileMenu(false)} className="py-1">Maswali 💬</a>
            <Link href="/wasambazaji" onClick={() => setShowMobileMenu(false)} className="py-1 text-[#E8A93B] font-bold">
              Wasambazaji 🤝
            </Link>
          </div>
        )}
      </header>

      {/* HERO SECTION */}
      <section className="bg-[#12182B] text-white px-4 py-10 sm:py-14 border-b border-white/10">
        <div className="max-w-6xl mx-auto grid grid-cols-1 md:grid-cols-2 gap-8 items-center">
          <div>
            <span className="inline-block bg-[#E8A93B]/20 text-[#E8A93B] text-xs font-bold px-3 py-1 rounded-full mb-3 border border-[#E8A93B]/30">
              ⚡ HUDUMA YA HARAKA & YA UHAKIKA
            </span>
            <h1 className="text-2xl sm:text-4xl font-extrabold leading-tight mb-4">
              Niagize Vitu Vyovyote Kutoka Dar es Salaam, China, USA na Dubai.
            </h1>
            <p className="text-white/70 text-xs sm:text-sm mb-6 max-w-md">
              Tafuta bidhaa au mashine yoyote - tunakununulia kutoka sokoni Kariakoo au Nje ya Nchi na kukuletea mkoani kwako kwa usalama.
            </p>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={openCustomOrderModal}
                className="bg-[#E8A93B] hover:bg-[#d4962d] text-[#12182B] px-5 py-3 rounded-xl font-bold text-xs transition-colors shadow-lg"
              >
                Niagize Kitu
              </button>
              <Link href="/wasambazaji" className="bg-white/10 hover:bg-white/20 text-white px-5 py-3 rounded-xl font-semibold text-xs border border-white/20 transition-colors">
                Jiunge Kama Msambazaji
              </Link>
            </div>

            <div className="mt-6 bg-white/5 border border-white/10 rounded-2xl p-4 max-w-sm overflow-hidden">
              <span className="text-[10px] font-bold text-[#E8A93B] uppercase tracking-wider">
                Fursa Zilizopo Ishi Kidijitali
              </span>
              <div key={fursaIdx} className="mt-2 flex items-center gap-3 fursa-fade">
                <span className="text-3xl shrink-0">{currentFursa.icon}</span>
                <div>
                  <p className="text-sm font-bold text-white leading-tight">{currentFursa.title}</p>
                  <p className="text-[11px] text-white/60 leading-snug">{currentFursa.desc}</p>
                </div>
              </div>
              <div className="flex gap-1.5 mt-3">
                {FURSA_ZA_ISHIKI.map((_, i) => (
                  <span
                    key={i}
                    className={`h-1 rounded-full transition-all duration-500 ${
                      i === fursaIdx ? "w-6 bg-[#E8A93B]" : "w-1.5 bg-white/20"
                    }`}
                  ></span>
                ))}
              </div>
            </div>
            <style jsx>{`
              @keyframes fursaFadeIn {
                from { opacity: 0; transform: translateY(6px); }
                to { opacity: 1; transform: translateY(0); }
              }
              .fursa-fade {
                animation: fursaFadeIn 0.5s ease-out;
              }
            `}</style>
          </div>

          <div className="bg-gradient-to-br from-[#1D2440] to-[#17A398]/20 border border-white/10 rounded-2xl p-6 shadow-2xl relative overflow-hidden">
            <div className="flex items-center justify-between mb-4">
              <span className="text-xs font-bold text-[#E8A93B] uppercase tracking-wider flex items-center gap-2">
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-green-500"></span>
                </span>
                Live Usafirishaji & Logistics
              </span>
              <span className="text-[10px] bg-white/10 px-2 py-0.5 rounded text-white/70">Real-time Updates</span>
            </div>

            <div className="bg-white/5 p-4 rounded-xl border border-white/10 transition-all duration-500">
              <div className="flex items-center justify-between mb-2">
                <span className="text-2xl">{currentRoute.flag}</span>
                <span className="text-xs font-bold text-[#17A398] bg-[#17A398]/10 px-2.5 py-1 rounded-full border border-[#17A398]/30">
                  {currentRoute.days}
                </span>
              </div>
              <h4 className="text-sm font-bold text-white mb-1">{currentRoute.name}</h4>
              <p className="text-[11px] text-white/60 mb-3">Mizigo inakaguliwa na kusafirishwa kila siku kwenda mikoa yote.</p>

              <div className="w-full bg-white/10 h-2 rounded-full overflow-hidden">
                <div
                  className="bg-[#17A398] h-full transition-all duration-1000 ease-out"
                  style={{ width: currentRoute.progress }}
                ></div>
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-white/10 flex flex-col gap-1.5 text-[11px] text-white/70">
              <div className="flex items-center justify-between flex-wrap gap-1">
                <span>💳 Vodacom Lipa Namba: <strong className="text-white">{LIPA_NAMBA}</strong></span>
                <span>🏦 NBC: <strong className="text-white">{NBC_ACCOUNT}</strong></span>
              </div>
              <span className="text-white/50">👤 Jina la Akaunti: <strong className="text-white/80">{ACCOUNT_NAME}</strong></span>
            </div>
          </div>
        </div>
      </section>

      {/* KUHUSU SISI */}
      <section id="kuhusu" className="max-w-6xl mx-auto px-4 py-10">
        <div className="text-center max-w-2xl mx-auto mb-8">
          <span className="inline-block bg-[#17A398]/10 text-[#0B5852] text-[10px] font-extrabold px-3 py-1 rounded-full uppercase tracking-wider mb-3">
            Kuhusu Sisi
          </span>
          <h2 className="text-xl sm:text-2xl font-bold mb-3">Ishi Kidijitali ni Nani?</h2>
          <p className="text-xs sm:text-sm text-[#6B7280] leading-relaxed">
            Ishi Kidijitali tunakuletea bidhaa mbalimbali kutoka China, USA, Dubai na hapa Dar es Salaam -
            vitu vinavyokusaidia kuongeza ubunifu kwenye biashara yako, kuishi maisha ya kidijitali,
            kupendezesha nyumba yako, kuanzisha biashara bila mtaji mkubwa, au kukuza biashara uliyonayo
            tayari. Tunashughulikia utafutaji, ununuzi, na usafirishaji - wewe unabaki na kazi ya kuuza
            au kutumia bidhaa hiyo.
          </p>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
          <div className="bg-white border border-[#E4DFD2] rounded-2xl p-4 text-center">
            <span className="text-2xl block mb-2">💡</span>
            <p className="text-[11px] sm:text-xs font-bold text-[#12182B]">Ubunifu wa Biashara</p>
          </div>
          <div className="bg-white border border-[#E4DFD2] rounded-2xl p-4 text-center">
            <span className="text-2xl block mb-2">🏠</span>
            <p className="text-[11px] sm:text-xs font-bold text-[#12182B]">Kupendezesha Nyumba</p>
          </div>
          <div className="bg-white border border-[#E4DFD2] rounded-2xl p-4 text-center">
            <span className="text-2xl block mb-2">🚀</span>
            <p className="text-[11px] sm:text-xs font-bold text-[#12182B]">Anza Bila Mtaji Mkubwa</p>
          </div>
          <div className="bg-white border border-[#E4DFD2] rounded-2xl p-4 text-center">
            <span className="text-2xl block mb-2">📈</span>
            <p className="text-[11px] sm:text-xs font-bold text-[#12182B]">Kukuza Biashara Yako</p>
          </div>
        </div>
      </section>

      {/* BILLBOARD - LVR */}
      <section className="relative w-full h-[420px] sm:h-[480px] overflow-hidden bg-[#12182B]">
        {LVR_BILLBOARD_SLIDES.map((slide, i) => {
          const isActive = i === billboardIdx;
          if (slide.type === "image") {
            return (
              <div key={i} className="absolute inset-0 transition-opacity duration-1000" style={{ opacity: isActive ? 1 : 0 }}>
                <img src={slide.src} alt="LVR Built Different" className="w-full h-full object-cover" />
                <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-black/20"></div>
                <div className="absolute inset-0 flex flex-col items-center justify-end pb-8 sm:pb-10">
                  <span className="text-white text-xl sm:text-2xl font-extrabold tracking-tight mb-4 drop-shadow-lg">LVR</span>
                  <a
                    href={`https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(LVR_WHATSAPP_MESSAGE)}`}
                    target="_blank"
                    rel="noreferrer"
                    className="bg-white hover:bg-gray-100 text-[#12182B] px-6 py-3 rounded-xl font-extrabold text-xs uppercase tracking-wider shadow-xl transition-colors"
                  >
                    Order Now
                  </a>
                </div>
              </div>
            );
          }
          return (
            <div
              key={i}
              className="absolute inset-0 bg-[#12182B] flex flex-col items-center justify-center text-center px-6 transition-opacity duration-1000"
              style={{ opacity: isActive ? 1 : 0 }}
            >
              <span className="text-white/70 text-[10px] font-bold uppercase tracking-[0.3em] mb-3">
                Streetwear • Lifestyle
              </span>
              <h2 className="text-white text-3xl sm:text-5xl font-extrabold tracking-tight mb-1">LVR</h2>
              <p className="text-white/60 text-xs sm:text-sm italic mb-5">built different</p>

              <p className="text-white text-sm sm:text-base max-w-md leading-relaxed mb-3 font-medium">
                {slide.en}
              </p>
              <p className="text-[#E8A93B]/90 text-xs sm:text-sm max-w-md leading-relaxed mb-5 italic">
                {slide.sw}
              </p>

              <p className="text-white text-sm sm:text-lg font-extrabold tracking-widest mb-1">
                {slide.slogan}
              </p>
              <p className="text-white/50 text-[10px] sm:text-xs tracking-wider mb-6">
                {slide.sloganSw}
              </p>

              <a
                href={`https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(LVR_WHATSAPP_MESSAGE)}`}
                target="_blank"
                rel="noreferrer"
                className="bg-white hover:bg-gray-100 text-[#12182B] px-6 py-3 rounded-xl font-extrabold text-xs uppercase tracking-wider shadow-xl transition-colors"
              >
                Order Now
              </a>
            </div>
          );
        })}

        <div className="absolute top-4 right-4 flex gap-1.5 z-10">
          {LVR_BILLBOARD_SLIDES.map((_, i) => (
            <span
              key={i}
              className={`h-1.5 rounded-full transition-all duration-500 ${i === billboardIdx ? "w-6 bg-white" : "w-1.5 bg-white/40"}`}
            ></span>
          ))}
        </div>
      </section>

      {/* DUKA KUU */}
      <section id="duka" className="max-w-6xl mx-auto px-4 py-10">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div>
            <h2 className="text-xl sm:text-2xl font-bold">Bidhaa Zilizopo Duka Kuu</h2>
            <p className="text-xs text-gray-500">Telezesha picha kuona zaidi, fungua bidhaa kusoma maelezo na kuchagua</p>
          </div>

          <div className="flex gap-2 flex-wrap">
            {CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                onClick={() => setCategory(cat.id)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all ${
                  category === cat.id ? "bg-[#12182B] text-white shadow" : "bg-white text-gray-600 border border-gray-200"
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <p className="text-xs text-gray-500 py-8 text-center">Inapakia bidhaa...</p>
        ) : filteredProducts.length === 0 ? (
          <p className="text-xs text-gray-500 py-8 text-center">Hakuna bidhaa kwenye category hii kwa sasa.</p>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 gap-3 sm:gap-5">
            {filteredProducts.map((p) => (
              <ProductCard
                key={p.id}
                product={p}
                reviews={reviewsByProduct[String(p.id)] || []}
                onShare={handleShareDevice}
                onOpenModal={handleOpenProductModal}
              />
            ))}
          </div>
        )}
      </section>

      {/* WEKEZA & MALIPO */}
      <section id="uwekezaji" className="max-w-6xl mx-auto px-4 py-10">
        <div className="bg-[#12182B] text-white rounded-3xl p-6 sm:p-10 border border-white/10 shadow-xl grid grid-cols-1 md:grid-cols-2 gap-8 items-center">
          <div>
            <span className="bg-[#E8A93B] text-black text-[10px] font-extrabold px-3 py-1 rounded-full uppercase tracking-wider">
              Mfumo wa Akiba & Malipo
            </span>
            <h2 className="text-2xl sm:text-3xl font-extrabold mt-3 leading-tight">
              Lipa Namba ya Vodacom & Akaunti ya NBC
            </h2>
            <p className="text-xs sm:text-sm text-white/70 mt-3 leading-relaxed">
              Tuma malipo au weka akiba kidogo kidogo kuanzia TZS 10,000. Lipa Namba yetu inakaribisha mitandao yote ya simu na benki.
            </p>
          </div>
          <div className="bg-white/5 p-6 rounded-2xl border border-white/10 text-xs text-white/80 space-y-4">
            <div>
              <p className="font-bold text-[#E8A93B] text-sm mb-1">📲 Lipa Namba (Vodacom):</p>
              <p className="text-xl font-black font-mono text-white">{LIPA_NAMBA}</p>
              <p className="text-[10px] text-white/60">Tigo Pesa, M-Pesa, Airtel Money, Halopesa & Benki</p>
            </div>
            <div className="pt-3 border-t border-white/10">
              <p className="font-bold text-[#E8A93B] text-sm mb-1">🏦 NBC Bank Account:</p>
              <p className="text-lg font-black font-mono text-white">{NBC_ACCOUNT}</p>
              <p className="text-[10px] text-white/60">Jina la Akaunti: {ACCOUNT_NAME}</p>
            </div>
          </div>
        </div>
      </section>

      {/* MASWALI NA MAJIBU (FAQ) */}
      <section id="maswali" className="max-w-3xl mx-auto px-4 py-10">
        <div className="text-center mb-6">
          <span className="inline-block bg-[#17A398]/10 text-[#0B5852] text-[10px] font-extrabold px-3 py-1 rounded-full uppercase tracking-wider mb-3">
            Maswali na Majibu
          </span>
          <h2 className="text-xl sm:text-2xl font-bold">Tunafanya Kazi Vipi?</h2>
        </div>

        <div className="space-y-2">
          {FAQ_ITEMS.map((item, idx) => (
            <div key={idx} className="bg-white border border-[#E4DFD2] rounded-xl overflow-hidden">
              <button
                onClick={() => setOpenFaqIdx(openFaqIdx === idx ? -1 : idx)}
                className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left"
              >
                <span className="text-xs sm:text-sm font-bold text-[#12182B]">{item.q}</span>
                <span className={`text-[#17A398] font-bold text-lg shrink-0 transition-transform ${openFaqIdx === idx ? "rotate-45" : ""}`}>+</span>
              </button>
              {openFaqIdx === idx && (
                <div className="px-4 pb-4">
                  <p className="text-xs sm:text-sm text-[#6B7280] leading-relaxed">{item.a}</p>
                </div>
              )}
            </div>
          ))}
        </div>

        <div className="mt-6 bg-[#12182B] text-white rounded-2xl p-5 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div>
            <p className="text-sm font-bold">Bado una swali?</p>
            <p className="text-xs text-white/60">Service Center: {SERVICE_CENTER_NUMBER}</p>
          </div>
          <a
            href={`https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent("Habari, nina swali kuhusu huduma zenu.")}`}
            target="_blank"
            rel="noreferrer"
            className="bg-[#25D366] hover:bg-[#1ea952] text-white text-xs font-bold px-5 py-2.5 rounded-xl transition-colors whitespace-nowrap"
          >
            💬 Wasiliana Nasi WhatsApp
          </a>
        </div>
      </section>

      {/* FOOTER */}
      <footer className="bg-[#12182B] text-white border-t border-white/10 py-10 px-4 text-xs">
        <div className="max-w-6xl mx-auto flex flex-col md:flex-row justify-between items-center gap-6">
          <div>
            <span className="font-bold text-sm text-[#E8A93B]">Ishi Kidijitali</span>
            <p className="text-white/50 text-[11px] mt-1">© {new Date().getFullYear()} Ishi Kidijitali. Haki zote zimehifadhiwa.</p>
          </div>

          <div className="flex items-center gap-3">
            <a href={SOCIAL_LINKS.instagram} target="_blank" rel="noreferrer" className="w-9 h-9 rounded-full bg-gradient-to-tr from-yellow-500 via-pink-500 to-purple-600 flex items-center justify-center hover:scale-110 transition-transform shadow">
              <svg className="w-5 h-5 fill-white" viewBox="0 0 24 24"><path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z"/></svg>
            </a>
            <a href={SOCIAL_LINKS.facebook} target="_blank" rel="noreferrer" className="w-9 h-9 rounded-full bg-[#1877F2] flex items-center justify-center hover:scale-110 transition-transform shadow">
              <svg className="w-5 h-5 fill-white" viewBox="0 0 24 24"><path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/></svg>
            </a>
            <a href={SOCIAL_LINKS.tiktok} target="_blank" rel="noreferrer" className="w-9 h-9 rounded-full bg-black flex items-center justify-center hover:scale-110 transition-transform shadow border border-white/20">
              <svg className="w-4 h-4 fill-white" viewBox="0 0 24 24"><path d="M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.82.56-1.31 1.52-1.28 2.51.02.83.42 1.63 1.07 2.15.77.63 1.8.88 2.76.71 1.05-.16 1.98-.87 2.37-1.87.27-.67.36-1.41.35-2.13V.02z"/></svg>
            </a>
            <a href={SOCIAL_LINKS.pinterest} target="_blank" rel="noreferrer" className="w-9 h-9 rounded-full bg-[#E60023] flex items-center justify-center hover:scale-110 transition-transform shadow">
              <svg className="w-5 h-5 fill-white" viewBox="0 0 24 24"><path d="M12 0C5.373 0 0 5.372 0 12c0 5.084 3.163 9.426 7.627 11.174-.105-.949-.2-2.405.042-3.441.218-.937 1.407-5.965 1.407-5.965s-.359-.719-.359-1.782c0-1.668.967-2.914 2.171-2.914 1.023 0 1.518.769 1.518 1.69 0 1.029-.655 2.568-.994 3.995-.283 1.194.599 2.169 1.777 2.169 2.133 0 3.772-2.249 3.772-5.495 0-2.873-2.064-4.882-5.012-4.882-3.414 0-5.418 2.561-5.418 5.207 0 1.031.397 2.138.893 2.738.098.119.112.224.083.345-.09.375-.293 1.199-.334 1.363-.053.225-.172.271-.401.165-1.495-.69-2.433-2.878-2.433-4.646 0-3.776 2.748-7.252 7.92-7.252 4.158 0 7.392 2.967 7.392 6.923 0 4.135-2.607 7.462-6.233 7.462-1.214 0-2.354-.629-2.758-1.379l-.749 2.848c-.269 1.045-1.004 2.352-1.498 3.146C9.57 23.812 10.763 24 12 24c6.627 0 12-5.373 12-12 0-6.628-5.373-12-12-12z"/></svg>
            </a>
            <a href={SOCIAL_LINKS.whatsapp} target="_blank" rel="noreferrer" className="w-9 h-9 rounded-full bg-[#25D366] flex items-center justify-center hover:scale-110 transition-transform shadow">
              <svg className="w-5 h-5 fill-white" viewBox="0 0 24 24"><path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946.003-6.556 5.338-11.891 11.893-11.891 3.181.001 6.167 1.24 8.413 3.488 2.245 2.248 3.481 5.236 3.48 8.414-.003 6.557-5.338 11.892-11.893 11.892-1.99-.001-3.951-.5-5.688-1.448l-6.305 1.654zm6.597-3.807c1.676.995 3.276 1.591 5.392 1.592 5.448 0 9.886-4.434 9.889-9.885.002-5.462-4.415-9.89-9.881-9.892-5.452 0-9.887 4.434-9.889 9.884-.001 2.225.651 3.891 1.746 5.634l-.999 3.648 3.742-.981z"/></svg>
            </a>
          </div>
        </div>
      </footer>

      {/* NIAGIZE KITU MODAL */}
      {showCustomOrderModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
          <div className="bg-white w-full max-w-md rounded-2xl p-5 sm:p-6 pt-0 relative shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="sticky top-0 z-30 bg-white pt-4 pb-2.5 mb-3 border-b border-gray-100 flex items-center justify-between">
              <h3 className="text-base font-bold text-[#12182B]">🛍️ Niagize Kitu Chochote</h3>
              <button
                type="button"
                onClick={closeCustomOrderModal}
                aria-label="Funga dirisha la Niagize"
                className="w-8 h-8 rounded-full bg-gray-100 hover:bg-red-100 text-[#12182B] hover:text-red-600 font-extrabold text-sm flex items-center justify-center transition-colors"
              >
                ✕
              </button>
            </div>

            {customOrderSubmittedSlip ? (
              <div className="flex flex-col items-center text-center py-4 px-2">
                <div className="w-12 h-12 rounded-full bg-green-100 flex items-center justify-center mb-2">
                  <span className="text-2xl">✅</span>
                </div>
                <h4 className="text-sm font-bold text-[#12182B] mb-1">Ombi Lako Limepokelewa!</h4>
                <p className="text-xs text-gray-500 mb-4 max-w-xs">
                  Kumbukumbu ya ombi lako inachapishwa hapa chini:
                </p>

                <ReceiptPrinterPreview
                  receipt={customOrderSubmittedSlip}
                  onDownload={downloadReceipt}
                  whatsappUrl={customOrderSubmittedSlip.whatsappUrl}
                />

                <button
                  type="button"
                  onClick={closeCustomOrderModal}
                  className="mt-1 w-full max-w-xs bg-[#12182B] hover:bg-[#17A398] text-white text-xs font-bold px-6 py-3 rounded-xl transition-colors"
                >
                  Sawa, Nimeelewa
                </button>
              </div>
            ) : (
              <>
                <p className="text-xs text-gray-500 mb-4">Chagua aina ya bidhaa/kifaa uone ada ya huduma (service fee), kisha tuma maelezo WhatsApp.</p>

                <form onSubmit={handleCustomOrderSubmit} className="space-y-3">
                  <div>
                    <label className="text-[11px] font-bold block mb-1">Chagua Aina ya Bidhaa / Kifaa:</label>
                    <select
                      value={customItemTier}
                      onChange={(e) => setCustomItemTier(e.target.value)}
                      className="w-full px-3 py-2 border rounded-xl text-xs focus:outline-none focus:border-[#17A398] bg-white font-semibold"
                    >
                      {NIAGIZE_TIERS.map((tier) => (
                        <option key={tier.id} value={tier.id}>
                          {tier.label} — {fmtTZS(tier.fee)}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-[11px] font-bold block mb-1">Jina la Bidhaa / Kifaa:</label>
                    <input
                      type="text"
                      required
                      placeholder="Mfano: Kiatu / iPhone / Laptop / Mashine"
                      value={customItemName}
                      onChange={(e) => setCustomItemName(e.target.value)}
                      className="w-full px-3 py-2 border rounded-xl text-xs focus:outline-none focus:border-[#17A398]"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[11px] font-bold block mb-1">Inapotoka:</label>
                      <select
                        value={customItemOrigin}
                        onChange={(e) => setCustomItemOrigin(e.target.value)}
                        className="w-full px-2 py-2 border rounded-xl text-xs focus:outline-none focus:border-[#17A398] bg-white font-semibold"
                      >
                        <option value="China / Nje ya Nchi">🇨🇳 China</option>
                        <option value="USA">🇺🇸 USA</option>
                        <option value="Dubai (UAE)">🇦🇪 Dubai</option>
                        <option value="Dar es Salaam / Kariakoo">🇹🇿 Dar es Salaam</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-[11px] font-bold block mb-1">Idadi (Quantity):</label>
                      <input
                        type="number"
                        min={1}
                        required
                        value={customItemQty}
                        onChange={(e) => setCustomItemQty(e.target.value)}
                        className="w-full px-3 py-2 border rounded-xl text-xs focus:outline-none focus:border-[#17A398]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-[11px] font-bold block mb-1">Njia ya Usafiri Unayopendelea:</label>
                    <select
                      value={customItemShippingMode}
                      onChange={(e) => setCustomItemShippingMode(e.target.value)}
                      className="w-full px-2 py-2 border rounded-xl text-xs focus:outline-none focus:border-[#17A398] bg-white font-semibold"
                    >
                      <option value="Ndege / Express (Haraka)">✈️ Ndege / Express (Haraka)</option>
                      <option value="Meli / Sea Cargo (Nafuu kwa mzigo mkubwa)">🚢 Meli / Sea Cargo</option>
                      <option value="Kariakoo → Mkoani (Basi / Express)">🚌 Kariakoo → Mkoani</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-[11px] font-bold block mb-1">Utaratibu wa Malipo:</label>
                    <div className="grid grid-cols-2 gap-2">
                      {NIAGIZE_PAYMENT_OPTIONS.map((opt) => {
                        const active = customItemPaymentMode === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setCustomItemPaymentMode(opt.id)}
                            className={`p-2.5 rounded-xl border text-left transition-all ${
                              active
                                ? "bg-[#12182B] text-white border-[#12182B] shadow"
                                : "bg-[#F7F3EA] text-[#12182B] border-[#E4DFD2] hover:border-[#17A398]"
                            }`}
                          >
                            <p className="text-[11px] font-extrabold leading-tight">{opt.label}</p>
                            <p className={`text-[9px] mt-1 leading-snug ${active ? "text-white/75" : "text-gray-500"}`}>
                              {opt.desc}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label className="text-[11px] font-bold block mb-1">Maelezo / Watt / Volt / Size / Rangi / Link:</label>
                    <textarea
                      rows={3}
                      placeholder="Weka maelezo ya bidhaa, vipimo/specs, au link yake..."
                      value={customItemDetails}
                      onChange={(e) => setCustomItemDetails(e.target.value)}
                      className="w-full px-3 py-2 border rounded-xl text-xs focus:outline-none focus:border-[#17A398]"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[11px] font-bold block mb-1">Mkoa Wako:</label>
                      <select
                        value={customItemMkoa}
                        onChange={(e) => setCustomItemMkoa(e.target.value)}
                        className="w-full px-2 py-2 border rounded-xl text-xs focus:outline-none focus:border-[#17A398] bg-white font-semibold"
                      >
                        {MIKOA.map((m) => (
                          <option key={m} value={m}>{m}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="text-[11px] font-bold block mb-1">Namba ya Simu:</label>
                      <input
                        type="tel"
                        required
                        placeholder="0754XXXXXX"
                        value={customItemPhone}
                        onChange={(e) => setCustomItemPhone(e.target.value)}
                        className="w-full px-3 py-2 border rounded-xl text-xs focus:outline-none focus:border-[#17A398]"
                      />
                    </div>
                  </div>

                  {(() => {
                    const activeTier = NIAGIZE_TIERS.find((t) => t.id === customItemTier) || NIAGIZE_TIERS[0];
                    const activePay =
                      NIAGIZE_PAYMENT_OPTIONS.find((p) => p.id === customItemPaymentMode) || NIAGIZE_PAYMENT_OPTIONS[0];
                    return (
                      <div className="bg-[#F7F3EA] border border-[#E4DFD2] rounded-xl p-3 text-xs space-y-1">
                        <div className="flex justify-between items-center">
                          <span className="text-gray-600">🛠️ Ada ya Huduma (Service Fee):</span>
                          <span className="font-extrabold text-[#17A398] text-sm">{fmtTZS(activeTier.fee)}</span>
                        </div>
                        <div className="flex justify-between items-center text-[11px]">
                          <span className="text-gray-600">💳 Malipo:</span>
                          <span className="font-bold text-[#12182B]">{activePay.shortLabel}</span>
                        </div>
                        <p className="text-[10px] text-gray-500">
                          Gharama ya bidhaa yenyewe na nauli ya usafiri (uzito/ujazo) itathibitishwa WhatsApp kabla ya malipo.
                        </p>
                      </div>
                    );
                  })()}

                  <button
                    type="submit"
                    className="w-full bg-[#25D366] hover:bg-[#1ea952] text-white text-xs font-bold py-3 rounded-xl transition-colors shadow mt-2"
                  >
                    💬 Tuma Ombi la Niagize WhatsApp
                  </button>
                </form>
              </>
            )}
          </div>
        </div>
      )}

      {/* PRODUCT DETAIL, REVIEWS/COMMENTS & SHARE MODAL */}
      {selectedProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
          <div className="bg-white w-full max-w-md rounded-2xl p-5 sm:p-6 pt-0 relative shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="sticky top-0 z-30 bg-white pt-4 pb-2.5 mb-2 border-b border-gray-100 flex items-center justify-between">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-gray-400">
                Maelezo ya Bidhaa
              </span>
              <button
                type="button"
                onClick={() => setSelectedProduct(null)}
                aria-label="Funga dirisha la bidhaa"
                className="w-8 h-8 rounded-full bg-gray-100 hover:bg-red-100 text-[#12182B] hover:text-red-600 font-extrabold text-sm flex items-center justify-center transition-colors"
              >
                ✕
              </button>
            </div>

            {justAddedToCart ? (
              <div className="flex flex-col items-center text-center py-8 px-2">
                <div className="w-14 h-14 rounded-full bg-green-100 flex items-center justify-center mb-3">
                  <span className="text-2xl">✅</span>
                </div>
                <h3 className="text-base font-bold text-[#12182B] mb-1">Imewekwa Kwenye Kikapu!</h3>
                <p className="text-xs text-gray-500 mb-6">{selectedProduct.name}</p>
                <div className="w-full space-y-2">
                  <button
                    onClick={handleContinueShopping}
                    className="w-full bg-white border-2 border-[#12182B] text-[#12182B] text-xs font-bold py-3 rounded-xl transition-all"
                  >
                    🛍️ Endelea Kununua
                  </button>
                  <button
                    onClick={handleGoToCartFromModal}
                    className="w-full bg-[#17A398] hover:bg-[#13847b] text-white text-xs font-bold py-3 rounded-xl transition-all shadow"
                  >
                    🛒 Nenda Kikapuni ({cartCount})
                  </button>
                </div>
              </div>
            ) : (
              <>
                {(() => {
                  const sizeObj = modalVariants.sizes.find((s) => s.name === selectedSize);
                  const colorObj = modalVariants.colors.find((c) => c.name === selectedColor);
                  const typeObj = modalVariants.types.find((t) => t.name === selectedType);
                  const optionObjs = Object.entries(modalVariants.options).map(([label, list]) =>
                    list.find((o) => o.name === selectedOptions[label])
                  );
                  const candidates = [...optionObjs, colorObj, typeObj, sizeObj];
                  const variantImage = candidates.find((c) => c?.image)?.image ?? null;
                  const variantPrice =
                    candidates.find((c) => c?.price !== null && c?.price !== undefined)?.price ?? null;
                  const effectiveShipping =
                    candidates.find((c) => c?.shipping_fee !== null && c?.shipping_fee !== undefined)?.shipping_fee ??
                    selectedProduct.shipping_fee;
                  const displayImage = variantImage || modalImages[modalGalleryIdx];
                  const displayPrice = variantPrice !== null ? variantPrice : selectedProduct.price;
                  const oldPrice = getOriginalPrice(selectedProduct, displayPrice);
                  const revCount = activeProductReviews.length;
                  const avgRev =
                    revCount > 0
                      ? (activeProductReviews.reduce((acc, item) => acc + (Number(item.rating) || 5), 0) / revCount).toFixed(1)
                      : null;

                  return (
                    <>
                      {(displayImage || modalImages.length > 0) && (
                        <div className="mb-4">
                          <div
                            className="h-48 sm:h-56 bg-[#F0FAF8] rounded-xl flex items-center justify-center overflow-hidden select-none touch-pan-y relative"
                            onTouchStart={handleSwipeStart}
                            onTouchEnd={(e) => !variantImage && handleSwipeEnd(e, modalImages.length, modalGalleryIdx, setModalGalleryIdx)}
                          >
                            {!variantImage && modalImages.length > 1 && (
                              <button
                                type="button"
                                onClick={() => setModalAutoSlidePaused((p) => !p)}
                                className="absolute top-2 right-2 bg-black/60 text-white text-[9px] font-bold px-2 py-0.5 rounded-full z-10"
                              >
                                {modalAutoSlidePaused ? "▶ Auto" : "⏸ Auto"}
                              </button>
                            )}

                            {displayImage ? (
                              <img src={displayImage} alt={selectedProduct.name} className="h-full object-contain pointer-events-none" draggable={false} />
                            ) : null}

                            {!variantImage && modalImages.length > 1 && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    pauseModalAutoSlideBriefly();
                                    setModalGalleryIdx((i) => (i - 1 + modalImages.length) % modalImages.length);
                                  }}
                                  className="absolute left-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-black/50 text-white text-sm font-bold flex items-center justify-center z-10"
                                >
                                  ‹
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    pauseModalAutoSlideBriefly();
                                    setModalGalleryIdx((i) => (i + 1) % modalImages.length);
                                  }}
                                  className="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-black/50 text-white text-sm font-bold flex items-center justify-center z-10"
                                >
                                  ›
                                </button>
                              </>
                            )}
                          </div>
                          {!variantImage && modalImages.length > 1 && (
                            <div className="flex justify-center gap-1.5 mt-2">
                              {modalImages.map((_, i) => (
                                <button
                                  key={i}
                                  type="button"
                                  onClick={() => {
                                    pauseModalAutoSlideBriefly();
                                    setModalGalleryIdx(i);
                                  }}
                                  className={`h-1.5 rounded-full transition-all ${i === modalGalleryIdx ? "w-5 bg-[#17A398]" : "w-1.5 bg-gray-300"}`}
                                />
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                      <h3 className="text-base font-bold text-[#12182B] mb-1">{selectedProduct.name}</h3>
                      <div className="flex items-center gap-1.5 text-xs mb-2">
                        {revCount > 0 ? (
                          <>
                            <span className="text-[#E8A93B]">{renderStars(Math.round(Number(avgRev)))}</span>
                            <span className="font-bold text-[#12182B]">{avgRev}</span>
                            <span className="text-gray-400">({revCount} {revCount === 1 ? "review" : "reviews"})</span>
                          </>
                        ) : (
                          <span className="text-gray-400 text-[11px]">☆ Bado hakuna review ya mteja</span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 mb-3">
                        <p className="text-sm font-extrabold text-[#17A398]">
                          {fmtTZS(displayPrice)}
                        </p>
                        {oldPrice && (
                          <span className="text-xs text-gray-400 line-through">
                            {fmtTZS(oldPrice)}
                          </span>
                        )}
                        {variantPrice !== null && variantPrice !== selectedProduct.price && !oldPrice && (
                          <span className="text-gray-400 font-normal line-through text-xs">{fmtTZS(selectedProduct.price)}</span>
                        )}
                        {Number(effectiveShipping) > 0 && (
                          <span className="text-[10px] font-bold bg-[#E8A93B]/20 text-[#9A6B12] px-2 py-0.5 rounded-full">
                            🚚 Usafiri: {fmtTZS(Number(effectiveShipping))} / pc
                          </span>
                        )}
                      </div>

                      {selectedProduct.description && (
                        <div className="bg-[#F7F3EA] border border-[#E4DFD2] rounded-xl p-3 mb-4">
                          <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#12182B] mb-1">
                            Maelezo ya Bidhaa:
                          </p>
                          <p className="text-xs text-[#374151] whitespace-pre-line leading-relaxed">
                            {selectedProduct.description}
                          </p>
                        </div>
                      )}
                    </>
                  );
                })()}

                {modalVariants.sizes.length > 0 && (
                  <div className="mb-4">
                    <label className="text-xs font-bold block mb-1">Chagua Size:</label>
                    <div className="flex gap-2 flex-wrap">
                      {modalVariants.sizes.map((sz) => (
                        <button
                          key={sz.name}
                          type="button"
                          onClick={() => setSelectedSize(sz.name)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold border ${selectedSize === sz.name ? "bg-[#12182B] text-white border-[#12182B]" : "bg-gray-50 border-gray-200"}`}
                        >
                          {sz.name}
                          {sz.price !== null && sz.price !== undefined && ` (${fmtTZS(sz.price)})`}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {modalVariants.colors.length > 0 && (
                  <div className="mb-4">
                    <label className="text-xs font-bold block mb-1">Chagua Rangi:</label>
                    <div className="flex gap-2 flex-wrap">
                      {modalVariants.colors.map((clr) => (
                        <button
                          key={clr.name}
                          type="button"
                          onClick={() => setSelectedColor(clr.name)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold border flex items-center gap-1.5 ${selectedColor === clr.name ? "bg-[#12182B] text-white border-[#12182B]" : "bg-gray-50 border-gray-200"}`}
                        >
                          {clr.image && (
                            <img src={clr.image} alt="" className="w-4 h-4 rounded-full object-cover" />
                          )}
                          {clr.name}
                          {clr.price !== null && clr.price !== undefined && ` (${fmtTZS(clr.price)})`}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {modalVariants.types.length > 0 && (
                  <div className="mb-4">
                    <label className="text-xs font-bold block mb-1">Chagua Aina / Uwezo (Watts, Voltage, n.k.):</label>
                    <div className="flex gap-2 flex-wrap">
                      {modalVariants.types.map((tp) => (
                        <button
                          key={tp.name}
                          type="button"
                          onClick={() => setSelectedType(tp.name)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold border ${selectedType === tp.name ? "bg-[#12182B] text-white border-[#12182B]" : "bg-gray-50 border-gray-200"}`}
                        >
                          {tp.name}
                          {tp.price !== null && tp.price !== undefined && ` (${fmtTZS(tp.price)})`}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {Object.entries(modalVariants.options).map(([label, list]) => (
                  <div key={label} className="mb-4">
                    <label className="text-xs font-bold block mb-1">Chagua {label}:</label>
                    <div className="flex gap-2 flex-wrap">
                      {list.map((opt) => (
                        <button
                          key={opt.name}
                          type="button"
                          onClick={() => setSelectedOptions((prev) => ({ ...prev, [label]: opt.name }))}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold border ${
                            selectedOptions[label] === opt.name ? "bg-[#12182B] text-white border-[#12182B]" : "bg-gray-50 border-gray-200"
                          }`}
                        >
                          {opt.name}
                          {opt.price !== null && opt.price !== undefined && ` (${fmtTZS(opt.price)})`}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}

                <div className="mb-4 flex items-center justify-between bg-[#F7F3EA] px-3 py-2 rounded-xl">
                  <span className="text-xs font-bold text-[#12182B]">Idadi (Quantity):</span>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setModalQty((q) => Math.max(1, q - 1))}
                      className="w-7 h-7 rounded-lg bg-white border border-gray-200 font-bold text-sm"
                    >
                      -
                    </button>
                    <span className="text-xs font-extrabold">{modalQty}</span>
                    <button
                      type="button"
                      onClick={() => setModalQty((q) => q + 1)}
                      className="w-7 h-7 rounded-lg bg-white border border-gray-200 font-bold text-sm"
                    >
                      +
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 mt-2">
                  <button
                    type="button"
                    onClick={handleAddToCartWithOptions}
                    className="w-full bg-[#12182B] hover:bg-[#1e2744] text-white text-xs font-bold py-3 px-2 rounded-xl transition-all shadow"
                  >
                    Weka Kwenye Kikapu 🛒
                  </button>
                  <button
                    type="button"
                    onClick={handleBuyNowFromModal}
                    className="w-full bg-[#17A398] hover:bg-[#13847b] text-white text-xs font-bold py-3 px-2 rounded-xl transition-all shadow"
                  >
                    Nunua ⚡
                  </button>
                </div>

                <div className="mt-4 pt-3 border-t border-gray-100 space-y-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <p className="text-[10px] font-bold text-gray-500 uppercase tracking-wider">
                      Sambaza Bidhaa Hii:
                    </p>
                    {distributorInfo.code ? (
                      <div className="flex items-center gap-2 text-[10px]">
                        <label className="flex items-center gap-1 cursor-pointer font-bold text-[#0B5852]">
                          <input
                            type="checkbox"
                            checked={includeRefOnShare}
                            onChange={(e) => setIncludeRefOnShare(e.target.checked)}
                          />
                          <span>
                            {distributorInfo.source === "account"
                              ? `Akaunti ya Msambazaji: ${distributorInfo.accountName} (${distributorInfo.code})`
                              : `Msambazaji: ${distributorInfo.code}`}
                          </span>
                        </label>
                        <button
                          type="button"
                          onClick={handleClearSavedRef}
                          className="text-red-500 font-bold hover:underline"
                        >
                          Futa
                        </button>
                      </div>
                    ) : (
                      <Link href="/wasambazaji" className="text-[10px] font-bold text-[#17A398] hover:underline">
                        Jiunge / Ingia Msambazaji →
                      </Link>
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => handleShareWhatsApp(selectedProduct)}
                      className="bg-[#25D366] hover:bg-[#1ea952] text-white text-[11px] font-bold py-2 px-2 rounded-xl transition-colors"
                    >
                      💬 WhatsApp
                    </button>
                    <button
                      type="button"
                      onClick={() => handleShareDevice(selectedProduct)}
                      className="bg-[#12182B] hover:bg-[#1e2744] text-white text-[11px] font-bold py-2 px-2 rounded-xl transition-colors"
                    >
                      📤 Share
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCopyLink(selectedProduct)}
                      className="bg-gray-100 hover:bg-gray-200 text-[#12182B] text-[11px] font-bold py-2 px-2 rounded-xl transition-colors"
                    >
                      {copiedProductId === selectedProduct.id ? "✓ Imenakiliwa" : "🔗 Copy Link"}
                    </button>
                  </div>
                </div>

                <div className="mt-5 pt-4 border-t border-gray-100 space-y-3">
                  <h4 className="text-xs font-extrabold text-[#12182B]">
                    💬 Reviews & Maoni ya Wateja ({activeProductReviews.length})
                  </h4>

                  <form onSubmit={handleSubmitReview} className="bg-[#F7F3EA] p-3 rounded-xl space-y-2">
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        placeholder="Jina lako (mfano: Asha)"
                        value={reviewerName}
                        onChange={(e) => setReviewerName(e.target.value)}
                        className="px-2.5 py-1.5 bg-white border border-gray-200 rounded-lg text-xs"
                      />
                      <select
                        value={reviewerRating}
                        onChange={(e) => setReviewerRating(Number(e.target.value))}
                        className="px-2.5 py-1.5 bg-white border border-gray-200 rounded-lg text-xs font-bold"
                      >
                        <option value={5}>★★★★★ (5/5)</option>
                        <option value={4}>★★★★☆ (4/5)</option>
                        <option value={3}>★★★☆☆ (3/5)</option>
                        <option value={2}>★★☆☆☆ (2/5)</option>
                        <option value={1}>★☆☆☆☆ (1/5)</option>
                      </select>
                    </div>
                    <textarea
                      rows={2}
                      required
                      placeholder="Andika comment au maoni yako kuhusu bidhaa hii..."
                      value={reviewerComment}
                      onChange={(e) => setReviewerComment(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-white border border-gray-200 rounded-lg text-xs"
                    />
                    <button
                      type="submit"
                      disabled={reviewSubmitting}
                      className="w-full bg-[#12182B] hover:bg-[#17A398] text-white text-xs font-bold py-2 rounded-lg transition-colors"
                    >
                      {reviewSubmitting ? "Inatuma..." : "Tuma Review / Comment"}
                    </button>
                    {reviewFeedback && (
                      <p className="text-[11px] font-bold text-[#0B5852]">{reviewFeedback}</p>
                    )}
                  </form>

                  <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                    {activeProductReviews.length === 0 ? (
                      <p className="text-[11px] text-gray-400 text-center py-2">
                        Hakuna maoni bado. Kuwa wa kwanza kuandika review ya bidhaa hii.
                      </p>
                    ) : (
                      activeProductReviews.map((rev) => (
                        <div key={rev.id} className="bg-gray-50 border border-gray-100 rounded-xl p-2.5 text-xs space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-[#12182B]">{rev.reviewer_name || "Mteja"}</span>
                            <span className="text-[#E8A93B] text-[11px]">{renderStars(rev.rating)}</span>
                          </div>
                          <p className="text-gray-600 text-[11px] leading-relaxed">{rev.comment}</p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* TRACKING MODAL */}
      {showTrackingModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
          <div className="bg-white w-full max-w-sm rounded-2xl p-6 relative shadow-2xl max-h-[85vh] overflow-y-auto">
            <button onClick={closeTrackingModal} className="absolute top-4 right-4 font-bold text-gray-400 hover:text-black">✕</button>
            <h3 className="text-base font-bold text-[#12182B] mb-3">📦 Fuatilia Mzigo Wako</h3>
            <p className="text-xs text-gray-500 mb-4">Weka namba ya simu uliyotumia wakati wa kuagiza, tutakuonyesha oda zako.</p>

            <form onSubmit={handleTrackOrder} className="flex gap-2 mb-4">
              <input
                type="text"
                required
                placeholder="0754XXXXXX"
                value={trackingInput}
                onChange={(e) => setTrackingInput(e.target.value)}
                className="flex-1 px-3 py-2 border rounded-xl text-xs focus:outline-none focus:border-[#17A398]"
              />
              <button
                type="submit"
                disabled={trackingLoading}
                className="bg-[#12182B] hover:bg-[#17A398] disabled:opacity-60 text-white text-xs font-bold px-4 py-2 rounded-xl transition-colors"
              >
                {trackingLoading ? "..." : "Tafuta"}
              </button>
            </form>

            {trackingError && (
              <p className="text-xs text-red-500 font-medium mb-3">⚠️ {trackingError}</p>
            )}

            {trackingResults && (
              <div className="space-y-3 mb-4">
                {trackingResults.map((order) => {
                  const journey = getOrderJourney(order, products);
                  return (
                    <div key={order.id} className="p-3 bg-[#F7F3EA] rounded-xl text-xs">
                      <div className="flex justify-between items-center mb-1">
                        <span className="font-bold text-[#12182B]">Oda #{order.id}</span>
                        <span className="bg-green-100 text-green-700 font-bold px-2 py-0.5 rounded-full text-[10px] uppercase">
                          {order.status || "pending"}
                        </span>
                      </div>
                      <p className="text-gray-600">📍 {order.region}</p>
                      <p className="text-gray-600">💵 {fmtTZS(order.total)}</p>
                      <p className="text-gray-400 text-[10px] mt-1 mb-2">
                        {order.created_at ? new Date(order.created_at).toLocaleString("sw-TZ") : ""}
                      </p>

                      {!journey.isCancelled && (
                        <div className="mt-2 pt-2 border-t border-black/5">
                          <div className="flex justify-between text-[8px] text-gray-500 font-semibold mb-2">
                            {journey.checkpoints.map((cp, i) => (
                              <span key={i} className={journey.progress >= cp.at ? "text-[#17A398]" : ""}>
                                {cp.label}
                              </span>
                            ))}
                          </div>
                          <div className="relative h-1.5 bg-gray-200 rounded-full overflow-visible">
                            <div
                              className="absolute left-0 top-0 h-full bg-[#17A398] rounded-full transition-all duration-1000 ease-out"
                              style={{ width: `${journey.progress}%` }}
                            ></div>
                            {journey.checkpoints.map((cp, i) => (
                              <div
                                key={i}
                                className="absolute top-1/2 w-2 h-2 rounded-full border-2 border-white"
                                style={{
                                  left: `${cp.at}%`,
                                  transform: "translate(-50%, -50%)",
                                  backgroundColor: journey.progress >= cp.at ? "#17A398" : "#D1D5DB",
                                }}
                              ></div>
                            ))}
                            <div
                              className="absolute top-1/2 tracking-icon-move"
                              style={{ left: `${journey.progress}%`, transform: "translate(-50%, -50%)" }}
                            >
                              <span className="text-base inline-block drop-shadow">{journey.icon}</span>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
            <style jsx>{`
              @keyframes trackingIconBob {
                0%, 100% { margin-top: 0px; }
                50% { margin-top: -3px; }
              }
              .tracking-icon-move {
                animation: trackingIconBob 1.4s ease-in-out infinite;
              }
            `}</style>

            <a
              href={`https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent("Habari, nataka msaada kuhusu mzigo wangu.")}`}
              target="_blank"
              rel="noreferrer"
              className="block text-center w-full bg-[#25D366] hover:bg-[#1ea952] text-white text-xs font-bold py-3 rounded-xl transition-colors"
            >
              Bado Una Swali? Wasiliana Nasi WhatsApp
            </a>
          </div>
        </div>
      )}

      {/* KIKAPU DRAWER */}
      {showCartDrawer && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-sm">
          <div className="bg-white w-full max-w-md h-full p-5 sm:p-6 flex flex-col justify-between relative shadow-2xl overflow-y-auto">
            <div>
              <div className="flex justify-between items-center pb-4 border-b border-gray-100">
                <h3 className="text-base font-bold text-[#12182B]">
                  {checkoutStatus === "success" ? "🛒 Kikapu Chako" : `🛒 Kikapu Chako (${cartCount})`}
                </h3>
                <button
                  onClick={() => (checkoutStatus === "success" ? closeCheckoutSuccess() : setShowCartDrawer(false))}
                  className="text-gray-400 font-bold hover:text-black"
                >
                  ✕
                </button>
              </div>

              {checkoutStatus === "success" ? (
                <div className="flex flex-col items-center justify-center text-center py-8 px-2">
                  <div className="w-14 h-14 rounded-full bg-green-100 flex items-center justify-center mb-3">
                    <span className="text-3xl">✅</span>
                  </div>
                  <h3 className="text-base font-bold text-[#12182B] mb-1">Ombi Lako Limepokelewa!</h3>
                  <p className="text-xs text-gray-500 mb-4 max-w-xs leading-relaxed">
                    Asante kwa oda yako. Risiti yako inachapishwa hapa chini:
                  </p>
                  <div className="w-full max-w-xs space-y-2">
                    <ReceiptPrinterPreview
                      receipt={lastOrder}
                      onDownload={downloadReceipt}
                    />
                    <button
                      onClick={closeCheckoutSuccess}
                      className="w-full bg-[#12182B] hover:bg-[#17A398] text-white text-xs font-bold px-6 py-3 rounded-xl transition-colors"
                    >
                      Sawa, Nimeelewa
                    </button>
                  </div>
                </div>
              ) : cart.length === 0 ? (
                <p className="text-xs text-gray-500 py-10 text-center">Kikapu chako kipo wazi kwa sasa.</p>
              ) : (
                <>
                  <div className="mt-4 space-y-3 max-h-[32vh] overflow-y-auto pr-1 border-b border-gray-100 pb-4">
                    {cart.map((item, idx) => {
                      const itemKey = item.cartItemId || item.id;
                      const unitShipping = Number(item.shipping_fee) || 0;
                      return (
                        <div key={itemKey || idx} className="p-3 bg-[#F7F3EA] rounded-xl flex items-center justify-between text-xs gap-2">
                          <div className="flex-1 pr-2">
                            <h4 className="font-bold text-[#12182B]">{item.name}</h4>
                            <div className="text-[10px] text-gray-500 flex flex-wrap gap-x-2">
                              {item.selectedSize && <span>Size: {item.selectedSize}</span>}
                              {item.selectedColor && <span>Rangi: {item.selectedColor}</span>}
                              {item.selectedType && <span>Aina: {item.selectedType}</span>}
                              {item.selectedOptions &&
                                Object.entries(item.selectedOptions).map(([label, val]) =>
                                  val ? <span key={label}>{label}: {val}</span> : null
                                )}
                            </div>
                            <div className="flex flex-wrap items-center gap-x-2 mt-0.5">
                              <span className="font-bold text-[#17A398]">{fmtTZS(item.price)}</span>
                              {unitShipping > 0 && (
                                <span className="text-[10px] text-[#9A6B12] font-semibold">
                                  + {fmtTZS(unitShipping)} usafiri/pc
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <button onClick={() => handleQtyChange(itemKey, -1)} className="bg-gray-200 text-black px-2 py-0.5 rounded font-bold">-</button>
                            <span className="font-bold">{item.qty || 1}</span>
                            <button onClick={() => handleQtyChange(itemKey, 1)} className="bg-gray-200 text-black px-2 py-0.5 rounded font-bold">+</button>
                            <button onClick={() => removeFromCart && removeFromCart(itemKey)} className="text-red-500 font-bold ml-1">✕</button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <form onSubmit={handleWhatsAppCheckout} className="mt-4 space-y-3">
                    <h4 className="text-xs font-extrabold text-[#12182B] uppercase tracking-wider">Taarifa za Mteja & Mkoa</h4>

                    <div>
                      <label className="text-[11px] font-bold block mb-1">Jina Kamili:</label>
                      <input
                        type="text"
                        required
                        placeholder="Mfano: Juma Ally"
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        className="w-full px-3 py-2 border rounded-xl text-xs focus:outline-none focus:border-[#17A398]"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-[11px] font-bold block mb-1">Simu (WhatsApp):</label>
                        <input
                          type="tel"
                          required
                          placeholder="0754XXXXXX"
                          value={customerPhone}
                          onChange={(e) => setCustomerPhone(e.target.value)}
                          className="w-full px-3 py-2 border rounded-xl text-xs focus:outline-none focus:border-[#17A398]"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-bold block mb-1">Mkoa Unapokaa:</label>
                        <select
                          value={customerMkoa}
                          onChange={(e) => setCustomerMkoa(e.target.value)}
                          className="w-full px-2 py-2 border rounded-xl text-xs focus:outline-none focus:border-[#17A398] bg-white font-semibold"
                        >
                          {MIKOA.map((m) => (
                            <option key={m} value={m}>{m}</option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="text-[11px] font-bold block mb-1">Wilaya / Eneo / Mtaa:</label>
                      <input
                        type="text"
                        required
                        placeholder="Mfano: Ubungo, Sinza au Mbeya Mjini"
                        value={customerAddress}
                        onChange={(e) => setCustomerAddress(e.target.value)}
                        className="w-full px-3 py-2 border rounded-xl text-xs focus:outline-none focus:border-[#17A398]"
                      />
                    </div>

                    <div>
                      <label className="text-[11px] font-bold block mb-1">Chagua Utaratibu wa Malipo:</label>
                      <div className="space-y-1.5">
                        {CHECKOUT_PAYMENT_OPTIONS.map((opt) => {
                          const active = checkoutPaymentMode === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => setCheckoutPaymentMode(opt.id)}
                              className={`w-full p-2.5 rounded-xl border text-left transition-all flex items-start justify-between gap-2 ${
                                active
                                  ? "bg-[#12182B] text-white border-[#12182B] shadow"
                                  : "bg-[#F7F3EA] text-[#12182B] border-[#E4DFD2] hover:border-[#17A398]"
                              }`}
                            >
                              <div>
                                <p className="text-xs font-extrabold leading-tight">{opt.label}</p>
                                <p className={`text-[10px] mt-0.5 leading-snug ${active ? "text-white/75" : "text-gray-500"}`}>
                                  {opt.desc}
                                </p>
                              </div>
                              <span
                                className={`mt-0.5 w-4 h-4 rounded-full border flex items-center justify-center text-[9px] shrink-0 ${
                                  active ? "border-[#E8A93B] bg-[#E8A93B] text-[#12182B] font-black" : "border-gray-300"
                                }`}
                              >
                                {active ? "✓" : ""}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="pt-3 border-t border-gray-100 space-y-1.5 bg-[#F7F3EA]/70 p-3 rounded-xl">
                      <div className="flex justify-between items-center text-xs text-gray-600">
                        <span>💳 Malipo:</span>
                        <span className="font-bold text-[#12182B]">
                          {(CHECKOUT_PAYMENT_OPTIONS.find((p) => p.id === checkoutPaymentMode) || CHECKOUT_PAYMENT_OPTIONS[0]).shortLabel}
                        </span>
                      </div>
                      <div className="flex justify-between items-center text-xs text-gray-600">
                        <span>💰 Bei ya Bidhaa (Subtotal):</span>
                        <span className="font-bold text-[#12182B]">{fmtTZS(cartSubtotal)}</span>
                      </div>
                      <div className="flex justify-between items-center text-xs text-gray-600">
                        <span>🚚 Gharama ya Usafiri (Shipping):</span>
                        <span className="font-bold text-[#9A6B12]">
                          {cartShippingTotal > 0 ? fmtTZS(cartShippingTotal) : "0 TZS (Bure)"}
                        </span>
                      </div>
                      <div className="flex justify-between items-center text-sm font-extrabold pt-1.5 border-t border-black/10">
                        <span>💵 Jumla Kuu:</span>
                        <span className="text-[#17A398] text-base">{fmtTZS(cartGrandTotal)}</span>
                      </div>
                      <button
                        type="submit"
                        disabled={checkoutStatus === "submitting"}
                        className="w-full bg-green-600 hover:bg-green-700 disabled:opacity-60 disabled:cursor-not-allowed text-white font-bold py-3 rounded-xl text-xs transition-colors flex items-center justify-center gap-2 shadow mt-2"
                      >
                        <span>
                          {checkoutStatus === "submitting" ? "⏳ Inatuma Oda..." : "💬 Tuma Oda Hii WhatsApp"}
                        </span>
                      </button>
                    </div>
                  </form>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </main>
  );
}