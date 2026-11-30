import { useTranslation } from "react-i18next";
import React, { useState, useEffect } from "react";
import {
  Search,
  ShoppingCart,
  User,
  Trash2,
  Plus,
  Minus,
  CreditCard,
  PauseCircle,
  RotateCcw,
  Maximize,
  Minimize,
  Grid,
  List as ListIcon,
  Barcode,
} from "lucide-react";

// Types
interface Product {
  id: string;
  name: string;
  price: number;
  image?: string;
  category: string;
  stock: number;
  sku: string;
}

interface CartItem extends Product {
  qty: number;
}

interface Customer {
  id: string;
  name: string;
  phone: string;
}

// Mock Data
const getMockProducts = (t: any): Product[] => [
  {
    id: "1",
    name: t('pos.k_21'),
    price: 150,
    category: t('pos.k_22'),
    stock: 50,
    sku: "TSH-001",
  },
  {
    id: "2",
    name: t('pos.k_23'),
    price: 350,
    category: t('pos.k_22'),
    stock: 30,
    sku: "JNS-002",
  },
  {
    id: "3",
    name: t('pos.k_24'),
    price: 450,
    category: t('pos.k_25'),
    stock: 15,
    sku: "DRS-003",
  },
  {
    id: "4",
    name: t('pos.k_26'),
    price: 600,
    category: t('pos.k_27'),
    stock: 10,
    sku: "SHS-004",
  },
  {
    id: "5",
    name: t('pos.k_28'),
    price: 800,
    category: t('pos.k_29'),
    stock: 5,
    sku: "BAG-005",
  },
  {
    id: "6",
    name: t('pos.k_30'),
    price: 1200,
    category: t('pos.k_22'),
    stock: 8,
    sku: "JKT-006",
  },
];

const getCategories = (t: any) => [t('pos.k_1'), t('pos.k_22'), t('pos.k_25'), t('pos.k_27'), t('pos.k_29')];

const POS = () => {
  const { t } = useTranslation();
  const MOCK_PRODUCTS = React.useMemo(() => getMockProducts(t), [t]);
  const CATEGORIES = React.useMemo(() => getCategories(t), [t]);
  // State
  const [cart, setCart] = useState<CartItem[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState(t('pos.k_1'));
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Computed
  const subtotal = cart.reduce((acc, item) => acc + item.price * item.qty, 0);
  const tax = subtotal * 0.14; // 14% VAT example
  const total = subtotal + tax;

  const filteredProducts = MOCK_PRODUCTS.filter((p) => {
    const matchesSearch =
      p.name.includes(searchQuery) || p.sku.includes(searchQuery);
    const matchesCategory =
      selectedCategory === t('pos.k_1') || p.category === selectedCategory;
    return matchesSearch && matchesCategory;
  });

  // Handlers
  const addToCart = (product: Product) => {
    setCart((prev) => {
      const existing = prev.find((item) => item.id === product.id);
      if (existing) {
        return prev.map((item) =>
          item.id === product.id ? { ...item, qty: item.qty + 1 } : item,
        );
      }
      return [...prev, { ...product, qty: 1 }];
    });
  };

  const removeFromCart = (productId: string) => {
    setCart((prev) => prev.filter((item) => item.id !== productId));
  };

  const updateQty = (productId: string, delta: number) => {
    setCart((prev) =>
      prev.map((item) => {
        if (item.id === productId) {
          const newQty = Math.max(1, item.qty + delta);
          return { ...item, qty: newQty };
        }
        return item;
      }),
    );
  };

  const clearCart = () => {
    if (window.confirm(t('pos.k_31'))) {
      setCart([]);
    }
  };

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen();
      setIsFullscreen(true);
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen();
        setIsFullscreen(false);
      }
    }
  };

  return (
    <div
      className="h-[calc(100dvh-64px)] bg-muted/40 flex flex-col md:flex-row overflow-hidden"
      dir="rtl"
    >
      {/* LEFT SIDE: PRODUCTS */}
      <div className="w-full md:w-2/3 flex flex-col border-e border-border h-full">
        {/* Top Bar */}
        <div className="p-4 bg-card border-b border-border flex justify-between items-center gap-4">
          <div className="relative flex-1">
            <Search className="absolute start-3 top-1/2 transform -translate-y-1/2 text-muted-foreground h-5 w-5" />
            <input
              type="text"
              placeholder={t('pos.k_32')}
              className="w-full ps-10 pe-4 py-2 border border-input rounded-lg focus:ring-2 focus:ring-ring focus:border-transparent"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              autoFocus
            />
            <Barcode className="absolute end-3 top-1/2 transform -translate-y-1/2 text-muted-foreground h-5 w-5 cursor-pointer hover:text-primary" />
          </div>

          <button
            onClick={toggleFullscreen}
            className="p-2 text-muted-foreground hover:bg-muted/50 rounded-lg"
            title={t('pos.k_33')}
          >
            {isFullscreen ? (
              <Minimize className="h-6 w-6" />
            ) : (
              <Maximize className="h-6 w-6" />
            )}
          </button>
        </div>

        {/* Categories */}
        <div className="px-4 py-2 bg-card border-b border-border overflow-x-auto flex gap-2 scrollbar-hide">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              onClick={() => setSelectedCategory(cat)}
              className={`px-4 py-2 rounded-full text-sm font-medium whitespace-nowrap transition-colors
                ${
                  selectedCategory === cat
                    ? "bg-primary text-primary-foreground shadow-md"
                    : "bg-muted text-muted-foreground hover:bg-muted/70"
                }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {/* Products Grid */}
        <div className="flex-1 overflow-y-auto p-4 bg-muted/40">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
            {filteredProducts.map((product) => (
              <div
                key={product.id}
                onClick={() => addToCart(product)}
                className="bg-card rounded-xl shadow-sm border border-border cursor-pointer hover:shadow-md transition-all hover:border-primary/40 flex flex-col overflow-hidden group"
              >
                <div className="h-32 bg-muted flex items-center justify-center relative">
                  {/* Placeholder Image */}
                  <div className="text-4xl">📦</div>
                  <div className="absolute top-2 end-2 bg-black/50 text-white text-xs px-2 py-1 rounded-full backdrop-blur-sm">
                    {product.stock} {t('pos.k_62')}
                  </div>
                </div>
                <div className="p-3 flex flex-col flex-1">
                  <h3 className="font-semibold text-foreground text-sm line-clamp-2 mb-1">
                    {product.name}
                  </h3>
                  <div className="mt-auto flex justify-between items-center">
                    <span className="font-bold text-primary">
                      {product.price} {t('pos.k_39')}
                    </span>
                    <div className="h-8 w-8 rounded-full bg-muted text-primary flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                      <Plus className="h-5 w-5" />
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
          {filteredProducts.length === 0 && (
            <div className="flex flex-col items-center justify-center h-full text-muted-foreground">
              <Search className="h-16 w-16 mb-4 opacity-20" />
              <p>{t('pos.k_34')}</p>
            </div>
          )}
        </div>
      </div>

      {/* RIGHT SIDE: CART */}
      <div className="w-full md:w-1/3 bg-card flex flex-col h-full shadow-xl z-10">
        {/* Customer Info */}
        <div className="p-4 border-b border-border/70 bg-muted/30">
          <div className="flex items-center justify-between mb-2">
            <h2 className="font-bold text-foreground flex items-center gap-2">
              <ShoppingCart className="h-5 w-5" />
              {t('pos.k_63')}
            </h2>
            <span className="bg-primary/10 text-primary text-xs px-2 py-1 rounded-full font-mono">
              #{Math.floor(Math.random() * 10000)}
            </span>
          </div>

          <div
            className="flex items-center gap-2 bg-card p-2 rounded-lg border border-dashed border-border cursor-pointer hover:border-primary/40 transition-colors"
            onClick={() =>
              setCustomer({ id: "new", name: t('pos.k_35'), phone: "" })
            }
          >
            <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center text-primary">
              <User className="h-4 w-4" />
            </div>
            {customer ? (
              <div className="flex-1">
                <p className="text-sm font-bold text-foreground">
                  {customer.name}
                </p>
                <p className="text-xs text-muted-foreground">{t('pos.k_36')}</p>
              </div>
            ) : (
              <div className="flex-1 text-muted-foreground text-sm">
                {t('pos.k_64')}
              </div>
            )}
            <Plus className="h-4 w-4 text-muted-foreground" />
          </div>
        </div>

        {/* Cart Items */}
        <div className="flex-1 overflow-y-auto p-2 space-y-2">
          {cart.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-muted-foreground opacity-60">
              <ShoppingCart className="h-16 w-16 mb-4" />
              <p>{t('pos.k_10')}</p>
              <p className="text-xs mt-2">{t('pos.k_37')}</p>
            </div>
          ) : (
            cart.map((item) => (
              <div
                key={item.id}
                className="flex items-center gap-3 p-3 bg-card rounded-lg border border-border/70 hover:border-primary/30 shadow-sm transition-all"
              >
                <div className="h-12 w-12 bg-muted rounded-md flex items-center justify-center flex-shrink-0">
                  📦
                </div>
                <div className="flex-1 min-w-0">
                  <h4 className="font-medium text-foreground text-sm truncate">
                    {item.name}
                  </h4>
                  <p className="text-xs text-muted-foreground">
                    {item.price} {t('pos.k_65')}
                  </p>
                </div>
                <div className="flex items-center gap-2 bg-muted/50 rounded-lg p-1">
                  <button
                    onClick={() => updateQty(item.id, -1)}
                    className="p-1 hover:bg-card hover:shadow-sm rounded-md transition-all text-foreground disabled:opacity-50"
                    disabled={item.qty <= 1}
                  >
                    <Minus className="h-3 w-3" />
                  </button>
                  <span className="text-sm font-bold w-6 text-center">
                    {item.qty}
                  </span>
                  <button
                    onClick={() => updateQty(item.id, 1)}
                    className="p-1 hover:bg-card hover:shadow-sm rounded-md transition-all text-primary"
                  >
                    <Plus className="h-3 w-3" />
                  </button>
                </div>
                <div className="text-right min-w-[60px]">
                  <p className="font-bold text-foreground text-sm">
                    {(item.price * item.qty).toLocaleString()}
                  </p>
                </div>
                <button
                  onClick={() => removeFromCart(item.id)}
                  className="p-2 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-lg transition-colors"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))
          )}
        </div>

        {/* Totals & Actions */}
        <div className="p-4 bg-card border-t border-border shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.05)]">
          <div className="space-y-2 mb-4">
            <div className="flex justify-between text-sm text-muted-foreground">
              <span>{t('pos.k_38')}</span>
              <span>{subtotal.toLocaleString()}{t('pos.k_39')}</span>
            </div>
            <div className="flex justify-between text-sm text-muted-foreground">
              <span>{t('pos.k_40')}</span>
              <span>{tax.toLocaleString()}{t('pos.k_39')}</span>
            </div>
            <div className="flex justify-between text-xl font-bold text-foreground pt-2 border-t border-border/70">
              <span>{t('pos.k_6')}</span>
              <span>{total.toLocaleString()}{t('pos.k_39')}</span>
            </div>
          </div>

          <div className="grid grid-cols-4 gap-2">
            <button
              onClick={clearCart}
              disabled={cart.length === 0}
              className="col-span-1 flex flex-col items-center justify-center p-2 rounded-lg bg-destructive/10 text-destructive hover:bg-destructive/20 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Trash2 className="h-5 w-5 mb-1" />
              <span className="text-xs font-medium">{t('pos.k_41')}</span>
            </button>

            <button
              disabled={cart.length === 0}
              className="col-span-1 flex flex-col items-center justify-center p-2 rounded-lg bg-warning/10 text-warning-foreground hover:bg-warning/20 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <PauseCircle className="h-5 w-5 mb-1" />
              <span className="text-xs font-medium">{t('pos.k_42')}</span>
            </button>

            <button
              disabled={cart.length === 0}
              className="col-span-2 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 active:scale-[0.98] transition-all flex items-center justify-center gap-2 shadow-lg disabled:opacity-50 disabled:cursor-not-allowed disabled:shadow-none"
            >
              <CreditCard className="h-6 w-6" />
              <div className="text-right">
                <div className="text-xs opacity-80 font-normal">{t('pos.k_43')}</div>
                <div className="font-bold leading-none">
                  {total.toLocaleString()} {t('pos.k_39')}
                </div>
              </div>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default POS;
