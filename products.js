/* =========================================================
   PRODUCTS.JS
   The single shared list of what this business sells.
   Used by seller.js (the tap-to-sell buttons) AND owner.js
   (the Purchases form + Inventory tab), so both sides always
   agree on product names, ids, and prices.

   Only "Smokie" price (KSh 40) was given in the brief.
   The rest are placeholders — change these numbers to match
   your real prices. This is the ONLY thing you need to edit
   in this file.
   ========================================================= */
const PRODUCTS = [
  { id: "smokie", name: "SMOKIE", price: 40, icon: "🌭" },
  { id: "smocha", name: "SMOCHA", price: 60, icon: "🥙" },      // placeholder price — please confirm
  { id: "waru", name: "WARU (Chips)", price: 100, icon: "🍟" }, // placeholder price — please confirm
  { id: "chapati", name: "CHAPATI", price: 20, icon: "🫓" },    // placeholder price — please confirm
  { id: "egg", name: "EGG", price: 20, icon: "🥚" },            // placeholder price — please confirm
  { id: "bun", name: "BUN", price: 10, icon: "🍞" },            // placeholder price — please confirm
];

const LOW_STOCK_THRESHOLD = 20; // remaining stock at/below this shows in red
