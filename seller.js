/* =========================================================
   SELLER.JS
   Powers the Seller Login screen and the tap-to-sell
   dashboard. No training needed — the seller just taps
   product buttons, then taps "FINISH SALE".
   ========================================================= */

/* ---------------------------------------------------------
   PRODUCT LIST & PRICES now live in products.js (shared with
   the Owner dashboard). Make sure products.js is loaded
   BEFORE this file in seller.html.
   --------------------------------------------------------- */

/* ---------------------------------------------------------
   STORAGE KEYS
   --------------------------------------------------------- */
const CURRENT_SELLER_KEY = "smokie_current_seller"; // who is logged in
const CART_KEY = "smokie_current_cart";              // in-progress sale
const LOCAL_SALES_KEY = "smokie_sales_local";         // full sales history (local backup)

/* ---------------------------------------------------------
   STATE
   "cart" = the sale currently being built (before Finish Sale).
   "actionHistory" = stack of product taps, used for Undo.
   --------------------------------------------------------- */
let cart = {};           // { productId: quantity }
let actionHistory = [];  // [productId, productId, ...] — most recent last

/* ========================= LOGIN ========================= */

function getCurrentSeller() {
  const raw = localStorage.getItem(CURRENT_SELLER_KEY);
  return raw ? JSON.parse(raw) : null;
}

function handleStartSelling() {
  const name = document.getElementById("seller-name").value.trim();
  const phone = document.getElementById("seller-phone").value.trim();

  if (!name) {
    alert("Please enter your name.");
    return;
  }
  if (!phone) {
    alert("Please enter your phone number.");
    return;
  }

  const seller = { name, phone };
  localStorage.setItem(CURRENT_SELLER_KEY, JSON.stringify(seller));
  showDashboard(seller);
}

function handleLogout() {
  // We only clear WHO is logged in — sales history stays saved.
  localStorage.removeItem(CURRENT_SELLER_KEY);
  document.getElementById("dashboard-screen").classList.add("hidden");
  document.getElementById("login-screen").classList.remove("hidden");
  document.getElementById("seller-subtitle").textContent = "Not logged in";
}

function showDashboard(seller) {
  document.getElementById("login-screen").classList.add("hidden");
  document.getElementById("dashboard-screen").classList.remove("hidden");
  document.getElementById("seller-subtitle").textContent = `${seller.name} · ${seller.phone}`;
  renderTodaySalesSummary();
}

/* ===================== PRODUCT GRID ===================== */

/** Builds the big tappable product buttons, once on page load. */
function renderProductGrid() {
  const grid = document.getElementById("product-grid");
  grid.innerHTML = "";

  PRODUCTS.forEach((product) => {
    const btn = document.createElement("button");
    btn.className = "btn-product";
    btn.id = `product-btn-${product.id}`;
    btn.innerHTML = `
      <span class="product-icon">${product.icon || "🍽"}</span>
      <span class="product-name">${product.name}</span>
      <span class="product-qty" id="qty-${product.id}">0</span>
      <span class="product-plus">tap for +1</span>
      <span class="product-total" id="total-${product.id}">KSh 0</span>
    `;
    btn.addEventListener("click", () => tapProduct(product.id));
    grid.appendChild(btn);
  });
}

/** Called every time a product button is tapped. */
function tapProduct(productId) {
  cart[productId] = (cart[productId] || 0) + 1;
  actionHistory.push(productId);
  saveCartToLocalStorage();
  refreshCartDisplay();
}

/** Updates the on-screen quantities and totals for every product, plus the grand total. */
function refreshCartDisplay() {
  let grandTotal = 0;

  PRODUCTS.forEach((product) => {
    const qty = cart[product.id] || 0;
    const lineTotal = qty * product.price;
    grandTotal += lineTotal;

    document.getElementById(`qty-${product.id}`).textContent = qty;
    document.getElementById(`total-${product.id}`).textContent = `KSh ${lineTotal}`;
  });

  document.getElementById("cart-total").textContent = grandTotal;

  // Disable Undo/Finish when there's nothing in the cart, so the
  // seller can't accidentally save an empty sale.
  const hasItems = Object.values(cart).some((q) => q > 0);
  document.getElementById("undo-btn").disabled = actionHistory.length === 0;
  document.getElementById("finish-sale-btn").disabled = !hasItems;
}

/* ===================== UNDO / RESET ===================== */

/** Removes the single most recent tap. */
function handleUndo() {
  const lastProductId = actionHistory.pop();
  if (!lastProductId) return;

  cart[lastProductId] = Math.max(0, (cart[lastProductId] || 0) - 1);
  saveCartToLocalStorage();
  refreshCartDisplay();
}

/** Clears the current in-progress sale (does NOT delete past completed sales). */
function handleReset() {
  const hasItems = Object.values(cart).some((q) => q > 0);
  if (!hasItems) return;

  const confirmed = confirm("Clear the current sale? This does not delete past completed sales.");
  if (!confirmed) return;

  cart = {};
  actionHistory = [];
  saveCartToLocalStorage();
  refreshCartDisplay();
}

function saveCartToLocalStorage() {
  localStorage.setItem(CART_KEY, JSON.stringify({ cart, actionHistory }));
}

function loadCartFromLocalStorage() {
  const raw = localStorage.getItem(CART_KEY);
  if (!raw) return;
  const saved = JSON.parse(raw);
  cart = saved.cart || {};
  actionHistory = saved.actionHistory || [];
}

/* ===================== FINISH SALE ===================== */

function handleFinishSale() {
  const seller = getCurrentSeller();
  const hasItems = Object.values(cart).some((q) => q > 0);
  if (!hasItems) return;

  const now = new Date();

  // Build the list of items actually sold (quantity > 0 only).
  const items = PRODUCTS.filter((p) => (cart[p.id] || 0) > 0).map((p) => ({
    productId: p.id,
    productName: p.name,
    quantity: cart[p.id],
    unitPrice: p.price,
    lineTotal: cart[p.id] * p.price,
  }));

  const totalAmount = items.reduce((sum, item) => sum + item.lineTotal, 0);

  const sale = {
    date: now.toISOString().slice(0, 10),      // e.g. "2026-08-01"
    time: now.toTimeString().slice(0, 5),        // e.g. "14:32"
    timestamp: now.toISOString(),
    items,
    totalAmount,
    sellerName: seller ? seller.name : "Unknown",
    sellerPhone: seller ? seller.phone : "",
  };

  // 1. Save to local sales history (always works, even offline).
  const history = getLocalSales();
  history.push(sale);
  localStorage.setItem(LOCAL_SALES_KEY, JSON.stringify(history));

  // 2. Queue for upload to the cloud (backend.js handles online/offline).
  queueForSync("sales.json", sale);

  // 3. If the Inventory module (step 4) is loaded, let it know
  //    stock was sold, so it can reduce "remaining stock".
  if (typeof deductInventoryForSale === "function") {
    deductInventoryForSale(items);
  }

  // 4. Clear the cart for the next customer.
  cart = {};
  actionHistory = [];
  saveCartToLocalStorage();
  refreshCartDisplay();
  renderTodaySalesSummary();

  alert(`Sale saved! Total: KSh ${totalAmount}`);
}

function getLocalSales() {
  const raw = localStorage.getItem(LOCAL_SALES_KEY);
  return raw ? JSON.parse(raw) : [];
}

/** Shows a quick running total of today's completed sales on the dashboard. */
function renderTodaySalesSummary() {
  const today = new Date().toISOString().slice(0, 10);
  const todaySales = getLocalSales().filter((s) => s.date === today);

  const el = document.getElementById("today-sales-summary");

  if (todaySales.length === 0) {
    el.textContent = "No sales yet today.";
    return;
  }

  const totalToday = todaySales.reduce((sum, s) => sum + s.totalAmount, 0);
  el.innerHTML = `<strong>${todaySales.length}</strong> sale(s) · <strong>KSh ${totalToday}</strong> total`;
}

/* =========================================================
   FUTURE FEATURE PLACEHOLDERS
   Not implemented yet — these are stub functions so a future
   developer (or you, later) has an obvious place to plug in
   each feature. See README.md "Future Features" section.
   ========================================================= */

/** Placeholder: print or share a receipt after a sale is finished. */
function printReceipt(sale) {
  // TODO: generate a receipt (e.g. via a small PDF library or a
  // Bluetooth thermal printer SDK) and open the browser's share/print dialog.
  console.log("printReceipt() called — not implemented yet.", sale);
}

/** Placeholder: charge the customer via M-Pesa STK Push instead of cash. */
function chargeViaMpesa(amount, customerPhone) {
  // TODO: call Safaricom's Daraja API STK Push endpoint from a small
  // backend (never call it directly from the browser — it needs a
  // secret key). Mark the sale as "paid via M-Pesa" once confirmed.
  console.log("chargeViaMpesa() called — not implemented yet.", amount, customerPhone);
}

/* ===================== INIT ===================== */

document.addEventListener("DOMContentLoaded", () => {
  renderProductGrid();
  loadCartFromLocalStorage();
  refreshCartDisplay();

  document.getElementById("start-selling-btn").addEventListener("click", handleStartSelling);
  document.getElementById("undo-btn").addEventListener("click", handleUndo);
  document.getElementById("reset-btn").addEventListener("click", handleReset);
  document.getElementById("finish-sale-btn").addEventListener("click", handleFinishSale);
  document.getElementById("logout-btn").addEventListener("click", handleLogout);

  // If someone is already logged in (e.g. page refreshed), skip login screen.
  const existingSeller = getCurrentSeller();
  if (existingSeller) {
    showDashboard(existingSeller);
  }
});
