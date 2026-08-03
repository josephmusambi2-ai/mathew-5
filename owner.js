/* =========================================================
   OWNER.JS
   Powers the Owner Login screen and the Owner Dashboard.
   The dashboard is built from TABS. Step 4 will add more
   tabs (Expenses, Purchases, Inventory, Profit) by adding
   to the TABS array below — nothing else needs to change.
   ========================================================= */

/* ---------------------------------------------------------
   OWNER PASSWORD
   Simple on purpose, per the brief. Change this any time.
   --------------------------------------------------------- */
const OWNER_PASSWORD = "12345";

const OWNER_SESSION_KEY = "smokie_owner_logged_in";
const LOCAL_SALES_KEY = "smokie_sales_local"; // same key seller.js writes to

/* ---------------------------------------------------------
   TABS
   Each tab needs: id, label, and a render function that
   fills in that tab's content. Add new entries here in
   later steps to extend the dashboard.
   --------------------------------------------------------- */
const TABS = [
  { id: "overview", label: "Overview", render: renderOverviewTab },
  { id: "history", label: "Sales History", render: renderHistoryTab },
  { id: "expenses", label: "Expenses", render: renderExpensesTab },
  { id: "purchases", label: "Purchases", render: renderPurchasesTab },
  { id: "inventory", label: "Inventory", render: renderInventoryTab },
  { id: "profit", label: "Profit", render: renderProfitTab },
  { id: "future", label: "Coming Soon", render: () => {} }, // static content, nothing to compute
];

const LOCAL_EXPENSES_KEY = "smokie_expenses_local";
const LOCAL_PURCHASES_KEY = "smokie_purchases_local";

let allSales = [];     // merged, deduplicated list of every sale
let allExpenses = [];  // merged, deduplicated list of every expense
let allPurchases = []; // merged, deduplicated list of every stock purchase

/* ========================= LOGIN ========================= */

function isOwnerLoggedIn() {
  return sessionStorage.getItem(OWNER_SESSION_KEY) === "true";
}

function handleOwnerLogin() {
  const entered = document.getElementById("owner-password").value;
  const errorEl = document.getElementById("owner-login-error");

  if (entered === OWNER_PASSWORD) {
    sessionStorage.setItem(OWNER_SESSION_KEY, "true");
    errorEl.classList.add("hidden");
    showOwnerDashboard();
  } else {
    errorEl.classList.remove("hidden");
  }
}

function handleOwnerLogout() {
  stopAutoRefresh();
  sessionStorage.removeItem(OWNER_SESSION_KEY);
  document.getElementById("owner-dashboard-screen").classList.add("hidden");
  document.getElementById("owner-login-screen").classList.remove("hidden");
  document.getElementById("owner-password").value = "";
}

function showOwnerDashboard() {
  document.getElementById("owner-login-screen").classList.add("hidden");
  document.getElementById("owner-dashboard-screen").classList.remove("hidden");
  renderTabs();
  loadAllData();
  startAutoRefresh();
}

/* ---------------------------------------------------------
   AUTO-REFRESH
   Pulls fresh data from GitHub every 30 seconds while the
   dashboard is open, so the owner sees new sales from other
   phones without needing to tap "Refresh Data" manually.
   Stops automatically on logout so it doesn't run forever
   in the background.
   --------------------------------------------------------- */
let ownerRefreshInterval = null;
const AUTO_REFRESH_MS = 30000; // 30 seconds

function startAutoRefresh() {
  stopAutoRefresh(); // avoid double intervals if called twice
  ownerRefreshInterval = setInterval(() => {
    if (navigator.onLine) loadAllData();
  }, AUTO_REFRESH_MS);
}

function stopAutoRefresh() {
  if (ownerRefreshInterval) {
    clearInterval(ownerRefreshInterval);
    ownerRefreshInterval = null;
  }
}

/* ========================= TABS ========================= */

/** Builds the row of tab buttons and wires up switching between them. */
function renderTabs() {
  const nav = document.getElementById("owner-nav-tabs");
  nav.innerHTML = "";

  TABS.forEach((tab, index) => {
    const btn = document.createElement("button");
    btn.textContent = tab.label;
    btn.className = index === 0 ? "active" : "";
    btn.addEventListener("click", () => switchTab(tab.id));
    btn.id = `tabbtn-${tab.id}`;
    nav.appendChild(btn);
  });
}

function switchTab(tabId) {
  TABS.forEach((tab) => {
    const panel = document.getElementById(`tab-${tab.id}`);
    const btn = document.getElementById(`tabbtn-${tab.id}`);
    if (!panel) return; // panel may not exist yet if a later step hasn't added its HTML

    if (tab.id === tabId) {
      panel.classList.remove("hidden");
      if (btn) btn.className = "active";
    } else {
      panel.classList.add("hidden");
      if (btn) btn.className = "";
    }
  });
}

/* ===================== LOADING DATA ===================== */

/**
 * loadAllData()
 * Pulls sales, expenses, and purchases from two places each
 * and merges them:
 *   1. This device's local backup (instant, works offline)
 *   2. GitHub's data/*.json files (the shared source of
 *      truth, so the owner sees records made on OTHER
 *      phones too)
 * Duplicates (the same record saved locally AND already
 * synced to GitHub) are removed using each record's unique
 * timestamp.
 */
async function loadAllData() {
  const [sales, expenses, purchases] = await Promise.all([
    loadCollection(LOCAL_SALES_KEY, "sales.json"),
    loadCollection(LOCAL_EXPENSES_KEY, "expenses.json"),
    loadCollection(LOCAL_PURCHASES_KEY, "purchases.json"),
  ]);

  allSales = sales;
  allExpenses = expenses;
  allPurchases = purchases;

  // Re-render whichever tabs are currently defined.
  TABS.forEach((tab) => tab.render());
  updateSyncBadge();
}

/**
 * loadCollection(localKey, githubFileName)
 * Generic loader used for sales, expenses, and purchases —
 * reads the local backup, tries to fetch the GitHub version,
 * merges them, and sorts newest-first.
 */
async function loadCollection(localKey, githubFileName) {
  const raw = localStorage.getItem(localKey);
  const local = raw ? JSON.parse(raw) : [];
  let remote = [];

  if (typeof backendReady !== "undefined" && backendReady && navigator.onLine) {
    try {
      remote = await fetchRecords(githubFileName);
    } catch (err) {
      console.warn(`Could not fetch ${githubFileName} from GitHub, showing local data only:`, err);
    }
  }

  const merged = mergeByTimestamp(local, remote);
  merged.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
  return merged;
}

function getLocalSales() {
  const raw = localStorage.getItem(LOCAL_SALES_KEY);
  return raw ? JSON.parse(raw) : [];
}

/** Combines two record lists, keeping only one copy of each unique record. */
function mergeByTimestamp(listA, listB) {
  const map = new Map();
  [...listA, ...listB].forEach((record) => {
    map.set(record.timestamp, record); // same timestamp = same record
  });
  return Array.from(map.values());
}

/** Saves a new record locally (instant) and queues it for GitHub sync. */
function saveNewRecord(localKey, githubFileName, record) {
  const raw = localStorage.getItem(localKey);
  const list = raw ? JSON.parse(raw) : [];
  list.push(record);
  localStorage.setItem(localKey, JSON.stringify(list));
  queueForSync(githubFileName, record);
}

/**
 * DELETE_CONFIG
 * Maps each record type ("sale" / "expense" / "purchase") to
 * everything deleteRecord() needs: its local storage key, its
 * GitHub file name, the in-memory array holding it, and which
 * tabs to re-render afterwards.
 */
const DELETE_CONFIG = {
  sale: { localKey: LOCAL_SALES_KEY, githubFile: "sales.json", list: () => allSales, setList: (l) => (allSales = l), rerender: ["history", "overview", "profit", "inventory"] },
  expense: { localKey: LOCAL_EXPENSES_KEY, githubFile: "expenses.json", list: () => allExpenses, setList: (l) => (allExpenses = l), rerender: ["expenses", "profit"] },
  purchase: { localKey: LOCAL_PURCHASES_KEY, githubFile: "purchases.json", list: () => allPurchases, setList: (l) => (allPurchases = l), rerender: ["purchases", "inventory"] },
};

/**
 * deleteRecord(type, timestamp)
 * Removes one record (by its unique timestamp) everywhere it
 * lives: this device's local storage, any pending sync-queue
 * entry for it, the cloud (if online and connected), and the
 * in-memory list — then re-renders the affected tabs.
 */
async function deleteRecord(type, timestamp) {
  const config = DELETE_CONFIG[type];
  if (!config) return;

  const confirmed = confirm("Delete this record? This cannot be undone.");
  if (!confirmed) return;

  // 1. Remove from this device's local backup.
  const raw = localStorage.getItem(config.localKey);
  const localList = raw ? JSON.parse(raw) : [];
  const updatedLocal = localList.filter((r) => r.timestamp !== timestamp);
  localStorage.setItem(config.localKey, JSON.stringify(updatedLocal));

  // 2. Remove it from the sync queue too, in case it hadn't
  //    uploaded to the cloud yet (otherwise it would get re-added
  //    on the next sync after we delete it from the cloud).
  const queue = getSyncQueue();
  const updatedQueue = queue.filter(
    (item) => !(item.file === config.githubFile && item.data.timestamp === timestamp)
  );
  saveSyncQueue(updatedQueue);

  // 3. Remove from the cloud, if we're online and connected.
  if (typeof backendReady !== "undefined" && backendReady && navigator.onLine) {
    try {
      await deleteRemoteRecord(config.githubFile, timestamp);
    } catch (err) {
      alert("Could not delete from the cloud (no internet or a sync error). It was removed from this device only — try again once you're back online.");
      console.warn("Cloud delete failed:", err);
    }
  } else {
    alert("You're offline or not connected to the cloud — removed from this device only. Reconnect and delete again to remove it everywhere.");
  }

  // 4. Update the in-memory list and re-render.
  config.setList(config.list().filter((r) => r.timestamp !== timestamp));
  config.rerender.forEach((tabId) => {
    const tab = TABS.find((t) => t.id === tabId);
    if (tab) tab.render();
  });
}

/** Wires up delete-button clicks for a table body using event delegation. */
function wireDeleteButtons(tbodyId) {
  const body = document.getElementById(tbodyId);
  if (!body) return;
  body.addEventListener("click", (e) => {
    const btn = e.target.closest(".btn-delete-row");
    if (!btn) return;
    deleteRecord(btn.dataset.type, btn.dataset.timestamp);
  });
}

/** Shared date-range helpers, reused by Overview and Profit tabs. */
function getDateRanges() {
  const now = new Date();
  const todayStr = now.toISOString().slice(0, 10);

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const yesterdayStr = yesterday.toISOString().slice(0, 10);

  const sevenDaysAgo = new Date(now);
  sevenDaysAgo.setDate(now.getDate() - 6); // last 7 days, including today

  const monthPrefix = todayStr.slice(0, 7); // "2026-08"

  return { todayStr, yesterdayStr, sevenDaysAgo, monthPrefix };
}

function startOfDay(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

/* ===================== TAB: OVERVIEW ===================== */

function renderOverviewTab() {
  const { todayStr, yesterdayStr, sevenDaysAgo, monthPrefix } = getDateRanges();

  const todaySales = allSales.filter((s) => s.date === todayStr);
  const yesterdaySales = allSales.filter((s) => s.date === yesterdayStr);
  const weekSales = allSales.filter((s) => new Date(s.date) >= startOfDay(sevenDaysAgo));
  const monthSales = allSales.filter((s) => s.date.startsWith(monthPrefix));

  const sum = (list) => list.reduce((total, s) => total + s.totalAmount, 0);

  document.getElementById("stat-today").textContent = `KSh ${sum(todaySales)}`;
  document.getElementById("stat-yesterday").textContent = `KSh ${sum(yesterdaySales)}`;
  document.getElementById("stat-week").textContent = `KSh ${sum(weekSales)}`;
  document.getElementById("stat-month").textContent = `KSh ${sum(monthSales)}`;
  document.getElementById("stat-total-revenue").textContent = `KSh ${sum(allSales)}`;
  document.getElementById("stat-total-sales").textContent = allSales.length;

  document.getElementById("best-seller").textContent = getBestSellingProduct(allSales);
}

/** Adds up quantities per product across all sales and returns the top one. */
function getBestSellingProduct(sales) {
  const qtyByProduct = {};

  sales.forEach((sale) => {
    sale.items.forEach((item) => {
      qtyByProduct[item.productName] = (qtyByProduct[item.productName] || 0) + item.quantity;
    });
  });

  const entries = Object.entries(qtyByProduct);
  if (entries.length === 0) return "No sales yet";

  entries.sort((a, b) => b[1] - a[1]);
  const [name, qty] = entries[0];
  return `${name} — ${qty} sold`;
}

/* ===================== TAB: SALES HISTORY ===================== */

function renderHistoryTab() {
  const body = document.getElementById("sales-history-body");
  const emptyState = document.getElementById("sales-history-empty");
  body.innerHTML = "";

  if (allSales.length === 0) {
    emptyState.classList.remove("hidden");
    return;
  }
  emptyState.classList.add("hidden");

  allSales.forEach((sale) => {
    const itemsSummary = sale.items
      .map((item) => `${item.productName} x${item.quantity}`)
      .join(", ");

    const row = document.createElement("tr");
    row.innerHTML = `
      <td>${sale.date}</td>
      <td>${sale.time}</td>
      <td>${sale.sellerName}</td>
      <td>${itemsSummary}</td>
      <td>KSh ${sale.totalAmount}</td>
      <td><button class="btn-delete-row" data-type="sale" data-timestamp="${sale.timestamp}">🗑</button></td>
    `;
    body.appendChild(row);
  });
}

/* ===================== TAB: EXPENSES ===================== */

function renderExpensesTab() {
  const { todayStr, monthPrefix } = getDateRanges();

  const todayExpenses = allExpenses.filter((e) => e.date === todayStr);
  const monthExpenses = allExpenses.filter((e) => e.date.startsWith(monthPrefix));
  const sum = (list) => list.reduce((total, e) => total + e.amount, 0);

  document.getElementById("stat-expenses-today").textContent = `KSh ${sum(todayExpenses)}`;
  document.getElementById("stat-expenses-month").textContent = `KSh ${sum(monthExpenses)}`;
  document.getElementById("stat-expenses-total").textContent = `KSh ${sum(allExpenses)}`;

  const body = document.getElementById("expenses-history-body");
  const emptyState = document.getElementById("expenses-history-empty");
  body.innerHTML = "";

  if (allExpenses.length === 0) {
    emptyState.classList.remove("hidden");
    return;
  }
  emptyState.classList.add("hidden");

  allExpenses.forEach((expense) => {
    const row = document.createElement("tr");
    row.innerHTML = `
      <td>${expense.date}</td>
      <td>${expense.description}</td>
      <td>KSh ${expense.amount}</td>
      <td><button class="btn-delete-row" data-type="expense" data-timestamp="${expense.timestamp}">🗑</button></td>
    `;
    body.appendChild(row);
  });
}

function handleAddExpense() {
  const date = document.getElementById("expense-date").value || getDateRanges().todayStr;
  const descSelect = document.getElementById("expense-description").value;
  const customText = document.getElementById("expense-other-text").value.trim();
  const description = descSelect === "Other" ? (customText || "Other") : descSelect;
  const amount = Number(document.getElementById("expense-amount").value);

  if (!amount || amount <= 0) {
    alert("Please enter a valid amount.");
    return;
  }

  const now = new Date();
  const expense = {
    date,
    time: now.toTimeString().slice(0, 5),
    timestamp: now.toISOString(),
    description,
    amount,
  };

  saveNewRecord(LOCAL_EXPENSES_KEY, "expenses.json", expense);
  allExpenses.unshift(expense);
  renderExpensesTab();
  renderProfitTab();

  // Reset the form for the next entry.
  document.getElementById("expense-amount").value = "";
  document.getElementById("expense-other-text").value = "";
  alert("Expense added.");
}

/* ===================== TAB: PURCHASES ===================== */

/** Fills the Product dropdown from products.js, once on page load. */
function populatePurchaseProductDropdown() {
  const select = document.getElementById("purchase-product");
  PRODUCTS.forEach((product) => {
    const option = document.createElement("option");
    option.value = product.id;
    option.textContent = product.name;
    select.insertBefore(option, select.lastElementChild); // keep "Other" at the bottom
  });
}

function renderPurchasesTab() {
  const body = document.getElementById("purchases-history-body");
  const emptyState = document.getElementById("purchases-history-empty");
  body.innerHTML = "";

  if (allPurchases.length === 0) {
    emptyState.classList.remove("hidden");
    return;
  }
  emptyState.classList.add("hidden");

  allPurchases.forEach((purchase) => {
    const row = document.createElement("tr");
    row.innerHTML = `
      <td>${purchase.date}</td>
      <td>${purchase.itemName}</td>
      <td>${purchase.quantity}</td>
      <td>${purchase.unit}</td>
      <td><button class="btn-delete-row" data-type="purchase" data-timestamp="${purchase.timestamp}">🗑</button></td>
    `;
    body.appendChild(row);
  });
}

function handleAddPurchase() {
  const date = document.getElementById("purchase-date").value || getDateRanges().todayStr;
  const productSelect = document.getElementById("purchase-product").value;
  const customText = document.getElementById("purchase-other-text").value.trim();
  const quantity = Number(document.getElementById("purchase-quantity").value);
  const unit = document.getElementById("purchase-unit").value.trim() || "pcs";

  if (!quantity || quantity <= 0) {
    alert("Please enter a valid quantity.");
    return;
  }

  const isOther = productSelect === "__other";
  if (isOther && !customText) {
    alert("Please type the item name.");
    return;
  }

  const matchedProduct = PRODUCTS.find((p) => p.id === productSelect);

  const now = new Date();
  const purchase = {
    date,
    time: now.toTimeString().slice(0, 5),
    timestamp: now.toISOString(),
    productId: isOther ? null : productSelect,       // ties to Inventory tab when it's a real product
    itemName: isOther ? customText : matchedProduct.name,
    quantity,
    unit,
  };

  saveNewRecord(LOCAL_PURCHASES_KEY, "purchases.json", purchase);
  allPurchases.unshift(purchase);
  renderPurchasesTab();
  renderInventoryTab();

  // Reset the form for the next entry.
  document.getElementById("purchase-quantity").value = "";
  document.getElementById("purchase-other-text").value = "";
  alert("Purchase recorded.");
}

/* ===================== TAB: INVENTORY ===================== */

/**
 * Inventory is fully computed — no separate storage needed.
 * Purchased = sum of purchase quantities for this product.
 * Sold = sum of sale quantities for this product.
 * Remaining = Purchased − Sold.
 */
function renderInventoryTab() {
  const body = document.getElementById("inventory-body");
  body.innerHTML = "";

  PRODUCTS.forEach((product) => {
    const purchased = allPurchases
      .filter((p) => p.productId === product.id)
      .reduce((sum, p) => sum + p.quantity, 0);

    const sold = allSales.reduce((sum, sale) => {
      const item = sale.items.find((i) => i.productId === product.id);
      return sum + (item ? item.quantity : 0);
    }, 0);

    const remaining = purchased - sold;
    const isLow = remaining <= LOW_STOCK_THRESHOLD;

    const row = document.createElement("tr");
    row.innerHTML = `
      <td>${product.name}</td>
      <td>${purchased}</td>
      <td>${sold}</td>
      <td class="${isLow ? "text-danger" : ""}">${remaining}${isLow ? " ⚠ Low stock" : ""}</td>
    `;
    body.appendChild(row);
  });
}

/* ===================== TAB: PROFIT ===================== */

function renderProfitTab() {
  const { todayStr, sevenDaysAgo, monthPrefix } = getDateRanges();

  const revenueFor = (list) => list.reduce((sum, s) => sum + s.totalAmount, 0);
  const expensesFor = (list) => list.reduce((sum, e) => sum + e.amount, 0);

  const todayRevenue = revenueFor(allSales.filter((s) => s.date === todayStr));
  const todayExpenses = expensesFor(allExpenses.filter((e) => e.date === todayStr));

  const weekRevenue = revenueFor(allSales.filter((s) => new Date(s.date) >= startOfDay(sevenDaysAgo)));
  const weekExpenses = expensesFor(allExpenses.filter((e) => new Date(e.date) >= startOfDay(sevenDaysAgo)));

  const monthRevenue = revenueFor(allSales.filter((s) => s.date.startsWith(monthPrefix)));
  const monthExpenses = expensesFor(allExpenses.filter((e) => e.date.startsWith(monthPrefix)));

  const totalRevenue = revenueFor(allSales);
  const totalExpenses = expensesFor(allExpenses);

  document.getElementById("stat-profit-today").textContent = `KSh ${todayRevenue - todayExpenses}`;
  document.getElementById("stat-profit-week").textContent = `KSh ${weekRevenue - weekExpenses}`;
  document.getElementById("stat-profit-month").textContent = `KSh ${monthRevenue - monthExpenses}`;
  document.getElementById("stat-profit-total").textContent = `KSh ${totalRevenue - totalExpenses}`;
}

/* ===================== DEMO / SAMPLE DATA ===================== */

/**
 * loadSampleData()
 * Fills local storage with a realistic week of sales, a few
 * expenses, and a stock purchase — purely so the owner can
 * see what a "real" dashboard looks like before real sales
 * come in. This does NOT touch GitHub automatically; it only
 * queues the records for sync like any normal save, so it's
 * safe to try and safe to clear again.
 */
function loadSampleData() {
  const confirmed = confirm(
    "This will add sample sales, expenses, and purchases to this device (and sync them like real data). Continue?"
  );
  if (!confirmed) return;

  const sample = generateSampleData();

  sample.sales.forEach((sale) => saveNewRecord(LOCAL_SALES_KEY, "sales.json", sale));
  sample.expenses.forEach((exp) => saveNewRecord(LOCAL_EXPENSES_KEY, "expenses.json", exp));
  sample.purchases.forEach((pur) => saveNewRecord(LOCAL_PURCHASES_KEY, "purchases.json", pur));

  loadAllData();
  alert("Sample data loaded.");
}

/** Builds 7 days of made-up (but realistic) sales/expenses/purchases. */
function generateSampleData() {
  const sales = [];
  const expenses = [];
  const purchases = [];
  const sellers = [{ name: "Wanjiku", phone: "0711223344" }, { name: "Otieno", phone: "0722334455" }];

  for (let daysAgo = 6; daysAgo >= 0; daysAgo--) {
    const day = new Date();
    day.setDate(day.getDate() - daysAgo);
    const dateStr = day.toISOString().slice(0, 10);

    // 3-6 sales spread through the day
    const salesToday = 3 + Math.floor(Math.random() * 4);
    for (let i = 0; i < salesToday; i++) {
      const seller = sellers[Math.floor(Math.random() * sellers.length)];
      const items = PRODUCTS
        .filter(() => Math.random() > 0.4)
        .map((p) => {
          const quantity = 1 + Math.floor(Math.random() * 4);
          return { productId: p.id, productName: p.name, quantity, unitPrice: p.price, lineTotal: quantity * p.price };
        });
      if (items.length === 0) continue;

      const hour = 8 + Math.floor(Math.random() * 12);
      const minute = Math.floor(Math.random() * 60);
      const timestamp = new Date(day.setHours(hour, minute, 0, 0)).toISOString();

      sales.push({
        date: dateStr,
        time: `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`,
        timestamp: `${timestamp}_sample_${daysAgo}_${i}`, // keep unique even if clock resolution collides
        items,
        totalAmount: items.reduce((sum, it) => sum + it.lineTotal, 0),
        sellerName: seller.name,
        sellerPhone: seller.phone,
      });
    }

    // One expense every couple of days
    if (daysAgo % 2 === 0) {
      const options = ["Charcoal", "Cooking Oil", "Transport", "Gas"];
      const description = options[Math.floor(Math.random() * options.length)];
      expenses.push({
        date: dateStr,
        time: "09:00",
        timestamp: `${dateStr}T09:00:00.000Z_sample_exp_${daysAgo}`,
        description,
        amount: 200 + Math.floor(Math.random() * 800),
      });
    }
  }

  // One big purchase at the start of the week
  const weekStart = new Date();
  weekStart.setDate(weekStart.getDate() - 6);
  const weekStartStr = weekStart.toISOString().slice(0, 10);

  purchases.push(
    { date: weekStartStr, time: "07:00", timestamp: `${weekStartStr}T07:00:00.000Z_sample_pur_1`, productId: "smokie", itemName: "SMOKIE", quantity: 200, unit: "pcs" },
    { date: weekStartStr, time: "07:05", timestamp: `${weekStartStr}T07:05:00.000Z_sample_pur_2`, productId: "egg", itemName: "EGG", quantity: 100, unit: "pcs" },
    { date: weekStartStr, time: "07:10", timestamp: `${weekStartStr}T07:10:00.000Z_sample_pur_3`, productId: "chapati", itemName: "CHAPATI", quantity: 50, unit: "pcs" },
    { date: weekStartStr, time: "07:15", timestamp: `${weekStartStr}T07:15:00.000Z_sample_pur_4`, productId: "bun", itemName: "BUN", quantity: 100, unit: "pcs" },
    { date: weekStartStr, time: "07:20", timestamp: `${weekStartStr}T07:20:00.000Z_sample_pur_5`, productId: null, itemName: "Potatoes", quantity: 20, unit: "kg" }
  );

  return { sales, expenses, purchases };
}

/** Wipes all local sales/expenses/purchases/pending-sync data on THIS device only. Cloud data is untouched. */
function clearAllLocalData() {
  const confirmed = confirm(
    "This clears sales, expenses, and purchases stored on THIS device only (data already synced to the cloud is not deleted). Continue?"
  );
  if (!confirmed) return;

  localStorage.removeItem(LOCAL_SALES_KEY);
  localStorage.removeItem(LOCAL_EXPENSES_KEY);
  localStorage.removeItem(LOCAL_PURCHASES_KEY);
  localStorage.removeItem("smokie_sync_queue");

  loadAllData();
  alert("Local data cleared.");
}

/* =========================================================
   FUTURE FEATURE PLACEHOLDERS
   Not implemented yet — obvious places to plug in each
   feature later. See README.md "Future Features" section.
   ========================================================= */

/** Placeholder: export the currently loaded sales/expenses as CSV. */
function exportReportsToCsv() {
  // TODO: convert allSales / allExpenses / allPurchases arrays to
  // CSV text and trigger a download (a Blob + <a download> works
  // well and needs no extra library).
  console.log("exportReportsToCsv() called — not implemented yet.");
}

/** Placeholder: text the owner a daily sales summary automatically. */
function sendDailySmsSummary(phoneNumber) {
  // TODO: call an SMS provider (e.g. Africa's Talking or Twilio) from
  // a small backend function, never directly from the browser (it
  // needs a secret API key). Trigger this on a daily schedule.
  console.log("sendDailySmsSummary() called — not implemented yet.", phoneNumber);
}

/** Placeholder: recognise a returning customer for loyalty rewards. */
function checkCustomerLoyalty(customerPhone) {
  // TODO: look up past sales by customer phone number (would need to
  // start collecting that at Finish Sale) and calculate a reward.
  console.log("checkCustomerLoyalty() called — not implemented yet.", customerPhone);
}

/* ===================== INIT ===================== */

document.addEventListener("DOMContentLoaded", () => {
  document.getElementById("owner-login-btn").addEventListener("click", handleOwnerLogin);
  document.getElementById("owner-password").addEventListener("keydown", (e) => {
    if (e.key === "Enter") handleOwnerLogin();
  });
  document.getElementById("owner-logout-btn").addEventListener("click", handleOwnerLogout);
  document.getElementById("refresh-btn").addEventListener("click", loadAllData);
  wireDeleteButtons("sales-history-body");
  wireDeleteButtons("expenses-history-body");
  wireDeleteButtons("purchases-history-body");
  document.getElementById("load-sample-data-btn").addEventListener("click", loadSampleData);
  document.getElementById("clear-sample-data-btn").addEventListener("click", clearAllLocalData);

  // Default the date pickers to today, so the owner usually
  // doesn't need to touch them.
  const todayStr = getDateRanges().todayStr;
  document.getElementById("expense-date").value = todayStr;
  document.getElementById("purchase-date").value = todayStr;

  // Expenses form
  populatePurchaseProductDropdown();
  document.getElementById("add-expense-btn").addEventListener("click", handleAddExpense);
  document.getElementById("expense-description").addEventListener("change", (e) => {
    document.getElementById("expense-other-wrap").classList.toggle("hidden", e.target.value !== "Other");
  });

  // Purchases form
  document.getElementById("add-purchase-btn").addEventListener("click", handleAddPurchase);
  document.getElementById("purchase-product").addEventListener("change", (e) => {
    document.getElementById("purchase-other-wrap").classList.toggle("hidden", e.target.value !== "__other");
  });

  if (isOwnerLoggedIn()) {
    showOwnerDashboard();
  }
});
