import fs from 'fs';

const lines = [];
const q = (s) => `'${String(s ?? '').replace(/'/g, "''")}'`;

lines.push('-- Full Database Clean & Seed from CSV');
lines.push('PRAGMA foreign_keys = OFF;');
lines.push('DELETE FROM sale_items;');
lines.push('DELETE FROM sales;');
lines.push('DELETE FROM stock_batches;');
lines.push('DELETE FROM stock_moves;');
lines.push('DELETE FROM purchase_items;');
lines.push('DELETE FROM purchases;');
lines.push('DELETE FROM account_transactions;');
lines.push('DELETE FROM variants;');
lines.push('DELETE FROM products;');
lines.push('DELETE FROM discount_groups;');
lines.push('DELETE FROM brands;');
lines.push('DELETE FROM sub_categories;');
lines.push('DELETE FROM main_categories;');
lines.push('DELETE FROM suppliers;');
lines.push('');

// Accounts: ensure Cash, bKash, Nagad, Bank, Loan/Friends exist
lines.push("INSERT OR IGNORE INTO accounts (id, name, type, opening_balance) VALUES (1, 'Cash in Hand', 'cash', 0);");
lines.push("INSERT OR IGNORE INTO accounts (id, name, type, opening_balance) VALUES (2, 'Bank Account', 'bank', 0);");
lines.push("INSERT OR IGNORE INTO accounts (id, name, type, opening_balance) VALUES (3, 'bKash', 'mfs', 0);");
lines.push("INSERT OR IGNORE INTO accounts (id, name, type, opening_balance) VALUES (4, 'Nagad', 'mfs', 0);");
lines.push("INSERT OR IGNORE INTO accounts (id, name, type, opening_balance) VALUES (5, 'Loan / From Friends', 'cash', 0);");
lines.push('');

// Suppliers
lines.push(`INSERT INTO suppliers (id, name, shop, phone, address, opening_due, current_due) VALUES
  (1, 'SSG (Power)', 'M/S Bhai Bhai Electric-Power', '01716328859', 'Sherpur-A', 0, 0),
  (2, 'SSG (Bright)', 'Jamil Traders-Bright', '01818116060', 'Sherpur-L', 0, 35635.04),
  (3, 'SQ Electric', 'SQ Electric', '', '', 0, 21318.70),
  (4, 'SQ Cables', 'SQ Wire & Cables Co. Ltd', '', 'Tinani Bazar, Sherpur', 0, 0);`);
lines.push('');

// Main Categories & Brands
lines.push(`INSERT INTO main_categories (id, name_en, name_bn) VALUES (1, 'Electrical & Lighting', 'ইলেকট্রিক্যাল ও লাইটিং');`);
lines.push(`INSERT INTO brands (id, name_en) VALUES (1, 'SSG'), (2, 'SQ');`);
lines.push('');

// Discount Groups
const groups = [
  [1, 'No Discount', 0, 0, 0],
  [2, 'GLS Bulb (25-100W)', 10, 0, 0],
  [3, 'LED Emergency', 20, 0, 0],
  [4, 'Bizoy Series LED Bulb', 14.5, 0, 0],
  [5, 'PC Others / Holder / Plugs', 10, 0, 0],
  [6, 'PSS Velvet / Kaffe / PC', 13, 0, 0],
  [7, 'TAPE', 11, 0, 0],
  [8, 'GSS Series (Lotus / Marble / Kito)', 10, 0, 0],
  [9, 'Super Star MCB', 11, 0, 0],
  [10, 'Distribution / Switch Box', 10, 0, 0],
  [11, 'Supreme Extension Socket', 10, 0, 0],
  [12, 'LED Bracket (Tube)', 20, 0, 0],
  [13, 'LED Ledlux Eye Safe Bulb', 10, 0, 0],
  [14, 'Decorative Down Panel', 8, 0, 0],
  [15, 'Super Star Mega Lux Max', 8, 0, 0],
  [16, 'SQ Cables', 10, 8, 0],
];
lines.push('INSERT INTO discount_groups (id, name, percent, spec1_pct, spec2_pct) VALUES');
lines.push(groups.map(([id, n, p, s1, s2]) => `  (${id}, ${q(n)}, ${p}, ${s1}, ${s2})`).join(',\n') + ';');
lines.push('');

// Sub Categories
const subCats = [
  'Lights', 'Switch & Socket', 'PC Others', 'PC', 'TAPE', 'GSS Lotus',
  'Electrical Tester', 'Super Star MCB', 'Piano Switch Box', 'Gang Surface Switch Box',
  'Distribution Box', 'Holder Accessories', 'Plugs & Sockets Accessories',
  'Ceiling Accessories', 'Supreme Extension Socket', 'GLS Bulb', 'LED Emergency',
  'Bizoy Series LED Bulb', 'GSS Marble', 'GSS Kito', 'LED Flood Light',
  'LED Bracket (Tube)', 'LED Ledlux Eye Safe Bulb', 'Torch Light',
  'Decorative Down Panel', 'Super Star Mega Lux Max', 'Cable', 'Flexible Cable'
];
const subCatMap = new Map(subCats.map((n, i) => [n, i + 1]));
lines.push('INSERT INTO sub_categories (id, main_category_id, name_en) VALUES');
lines.push(subCats.map((n, i) => `  (${i + 1}, 1, ${q(n)})`).join(',\n') + ';');
lines.push('');

// Helper to track products & variants
const products = [];
const variantMap = new Map(); // key: sku -> { id, ... }

function addProduct({ sku, name, subCat, brandId, unit, groupId, listPrice, exactCost }) {
  if (variantMap.has(sku)) return variantMap.get(sku);
  const id = products.length + 1;
  products.push({ id, sku, name, subCatId: subCatMap.get(subCat) || 1, brandId, unit, groupId, listPrice, exactCost });
  variantMap.set(sku, id);
  return id;
}

// 1. SQ Memo 304343 (2026-11-25)
const sqMemoItems = [
  ['SQ-8W-ACDC', '8W AC/DC', 'Lights', 6, 480],
  ['SQ-10W-ACDC', '10W AC/DC', 'Lights', 10, 493.5],
  ['SQ-12W-ACDC', '12W AC/DC', 'Lights', 10, 546],
  ['SQ-15W-ACDC', '15W AC/DC', 'Lights', 10, 650],
  ['SQ-18W-ACDC', '18W AC/DC', 'Lights', 6, 720],
  ['SQ-5W-LED', '5W LED Bulb', 'Lights', 24, 94.5],
  ['SQ-7W-LED', '7W LED Bulb', 'Lights', 24, 96.6],
  ['SQ-9W-LED', '9W LED Bulb', 'Lights', 12, 135.5],
  ['SQ-12W-LED', '12W LED Bulb', 'Lights', 24, 139.6],
  ['SQ-15W-LED', '15W LED Bulb', 'Lights', 12, 186.9],
  ['SQ-18W-LED', '18W LED Bulb', 'Lights', 6, 198.5],
  ['SQ-20W-LED', '20W LED Bulb', 'Lights', 6, 248],
  ['SQ-30W-LED', '30W LED Bulb', 'Lights', 4, 310],
  ['SQ-40W-LED', '40W LED Bulb', 'Lights', 2, 420],
  ['SQ-40W-TUBE', '40W Tube Light', 'Lights', 6, 567],
  ['SQ-9W-CLR', '9W Colour LED', 'Switch & Socket', 10, 160],
  ['SQ-DEEM', 'Deem Light', 'Switch & Socket', 24, 46.2],
  ['SQ-6W-PNL', '6W Panel Light', 'Switch & Socket', 6, 268.5],
  ['SQ-12W-PNL', '12W Panel Light', 'Switch & Socket', 6, 469],
  ['SQ-15W-CAP', '15W Capsul Light', 'Switch & Socket', 3, 422.6],
  ['SQ-8PIN-SKT', '8 Pin Socket', 'Switch & Socket', 12, 190],
  ['SQ-BOTT-HLD', 'Botten Holder', 'Switch & Socket', 24, 43],
  ['SQ-PEND-HLD', 'Pendent Holder', 'Switch & Socket', 24, 42],
  ['SQ-2PIN-SKT', '2 Pin Socket', 'Switch & Socket', 12, 45.7],
  ['SQ-SP-BRK', 'SP Breaker 6/10/16/20/25/32A', 'Switch & Socket', 25, 160.8],
  ['SQ-DP-BRK-32', 'DP Breaker 16/20/32A', 'Switch & Socket', 9, 321.6],
  ['SQ-DP-BRK-63', 'DP Breaker 40/63A', 'Switch & Socket', 6, 345.4],
];

// 2. SSG Power 25-Nov (134696-26112514154000)
const ssgPower1 = [
  ['SSG-BEDSW-1W', 'BED SWITCH 1WAY', 'PC Others', 5, 12, 36, 10, 31.43],
  ['SSG-PC-FUSE', 'PREMIUM FUSE', 'PC', 6, 12, 37, 13, 31.23],
  ['SSG-PC-IND', 'PREMIUM INDICATOR', 'PC', 6, 12, 33, 13, 27.85],
  ['SSG-PC-SW1W', 'PREMIUM 1WAY SWITCH', 'PC', 6, 24, 31, 13, 26.16],
  ['SSG-PC-SKT2P', 'PREMIUM 2PIN SOCKET (NEW)', 'PC', 6, 24, 34.5, 13, 29.12],
  ['SSG-TAPE-8Y-BLK', 'SUPER STAR PVC TAPE 8Y BLACK (0.15MM)', 'TAPE', 7, 12, 19, 11, 16.40],
  ['SSG-TAPE-8Y-RED', 'SUPER STAR PVC TAPE 8Y RED (0.15MM)', 'TAPE', 7, 12, 19, 11, 16.40],
  ['SSG-TAPE-10Y-YEL', 'SUPER STAR PVC TAPE 10Y YELLOW (0.15MM)', 'TAPE', 7, 12, 21, 11, 18.13],
  ['SSG-TAPE-10Y-WHT', 'SUPER STAR PVC TAPE 10Y WHITE (0.15MM)', 'TAPE', 7, 12, 21, 11, 18.13],
  ['SSG-LOTUS-ARCS', 'ALL ROUNDER COMBINED SOCKET', 'GSS Lotus', 8, 10, 311, 10, 271.51],
  ['SSG-TESTER-T02', 'Super Star Electrical Tester (T-02) 145mm', 'Electrical Tester', 1, 24, 51, 0, 49.47],
  ['SSG-MCB-SP-10A', 'SUPER STAR - SP MCB 10A 03KA', 'Super Star MCB', 9, 12, 181.5, 11, 156.70],
  ['SSG-MCB-SP-16A', 'SUPER STAR - SP MCB 16A 03KA', 'Super Star MCB', 9, 6, 181.5, 11, 156.70],
  ['SSG-MCB-SP-6A', 'SUPER STAR - SP MCB 06A 03KA', 'Super Star MCB', 9, 6, 181.5, 11, 156.70],
  ['SSG-MCB-DP-32A', 'SUPER STAR - DP MCB 32A 03KA', 'Super Star MCB', 9, 3, 374.5, 11, 323.32],
  ['SSG-MCB-DP-10A', 'SUPER STAR - DP MCB 10A 03KA', 'Super Star MCB', 9, 3, 351.5, 11, 303.46],
  ['SSG-MCB-DP-16A', 'SUPER STAR - DP MCB 16A 03KA', 'Super Star MCB', 9, 3, 351.5, 11, 303.46],
  ['SSG-MCB-DP-20A', 'SUPER STAR - DP MCB 20A 03KA', 'Super Star MCB', 9, 3, 351.5, 11, 303.46],
  ['SSG-PSB-1H', 'PIANO SWITCH BOX - 1 HOLE', 'Piano Switch Box', 10, 6, 24, 10, 20.95],
  ['SSG-PSB-2H', 'PIANO SWITCH BOX - 2 HOLE', 'Piano Switch Box', 10, 12, 31, 10, 27.06],
  ['SSG-PSB-3H', 'PIANO SWITCH BOX - 3 HOLE', 'Piano Switch Box', 10, 6, 34, 10, 29.68],
  ['SSG-PSB-4H', 'PIANO SWITCH BOX - 4 HOLE', 'Piano Switch Box', 10, 6, 40.5, 10, 35.36],
  ['SSG-PSBD-6X8', 'PIANO SWITCH BOARD - 6 X 8 (B&W)', 'Piano Switch Box', 10, 12, 68, 10, 59.37],
  ['SSG-GSB-1G', '1 GANG SURFACE SWITCH BOX', 'Gang Surface Switch Box', 10, 12, 24, 10, 20.95],
  ['SSG-DB-1W', 'ELECTRICAL DISTRIBUTION BOX - 1 WAY', 'Distribution Box', 10, 12, 48, 10, 41.91],
  ['SSG-DB-2W', 'ELECTRICAL DISTRIBUTION BOX - 2 WAY', 'Distribution Box', 10, 12, 57, 10, 49.76],
  ['SSG-DB-23W', 'ELECTRICAL DISTRIBUTION BOX - 2 & 3 WAY', 'Distribution Box', 10, 6, 65, 10, 56.75],
  ['SSG-HLD-HEX-B22', 'ULTRA HEXAGON HOLDER-B22', 'Holder Accessories', 5, 12, 81, 10, 70.72],
  ['SSG-HLD-PEND-B22', 'SS PENDENT HOLDER B22', 'Holder Accessories', 5, 12, 35.5, 10, 30.99],
  ['SSG-HLD-BATT-B22', 'ROUND BATTEN HOLDER B22 B&W-NEW', 'Holder Accessories', 5, 12, 44, 10, 38.41],
  ['SSG-HLD-DECO-GLD', 'ROUND DECORATIVE COMBINED HOLDER-GOLDEN', 'Holder Accessories', 5, 12, 106.5, 10, 92.98],
  ['SSG-PLUG-2P', '2 PIN PLUG', 'Plugs & Sockets Accessories', 5, 12, 39, 10, 34.05],
  ['SSG-SKT-R2P', 'ROUND 2PIN SOCKET', 'Plugs & Sockets Accessories', 5, 12, 55.5, 10, 48.45],
  ['SSG-PLUG-3P-FLAT', '3 PIN FLAT PLUG', 'Plugs & Sockets Accessories', 5, 12, 108.5, 10, 94.72],
  ['SSG-SKT-MULTI-2P', 'MULTI SOCKT TA 2PIN', 'Plugs & Sockets Accessories', 5, 12, 52, 10, 45.40],
  ['SSG-PLUG-3P-SM', '3 PIN PLUG (SMALL)', 'Plugs & Sockets Accessories', 5, 12, 68.5, 10, 59.80],
  ['SSG-CR-HEX-03', 'HEXAGON CEILING ROSE (CR-03)', 'Ceiling Accessories', 5, 10, 84.5, 10, 73.77],
  ['SSG-CR-DECO-GLD', 'ROUND DECORATIVE CEILING ROSE-GOLDEN', 'Ceiling Accessories', 5, 6, 95.5, 10, 83.37],
  ['SSG-EXT-2P-3S', '2PIN 3S SUPREME EXTENSION SOCKET (15)', 'Supreme Extension Socket', 11, 2, 759, 10, 662.63],
  ['SSG-EXT-2P-4S', '2PIN 4S SUPREME EXTENSION SOCKET (15)', 'Supreme Extension Socket', 11, 4, 835.5, 10, 729.42],
  ['SSG-EXT-2P-5S', '2PIN 5S SUPREME EXTENSION SOCKET (15)', 'Supreme Extension Socket', 11, 1, 930, 10, 811.92],
];

// 3. SSG Bright 26-Nov (716363-26112114116682)
const ssgBright1 = [
  ['SSG-GLS-100W-B22', '100W CLEAR B-22', 'GLS Bulb', 2, 24, 35, 10, 30.31],
  ['SSG-GLS-60W-B22', '60W CLEAR B-22', 'GLS Bulb', 2, 12, 32, 10, 27.71],
  ['SSG-LED-EL-5W-B22', 'AC LED 05W DL BULB B-22 SMART LUX EL', 'LED Emergency', 3, 6, 550, 20, 423.41],
  ['SSG-LED-EL-8W-B22', 'AC LED 08W DL BULB B-22 SMART LUX EL', 'LED Emergency', 3, 6, 620, 20, 477.30],
  ['SSG-LED-EL-12W-B22', 'EMERGENCY AC LED 12W DL BULB B-22', 'LED Emergency', 3, 6, 740, 20, 569.68],
  ['SSG-LED-EL-18W-B22', 'EMERGENCY AC LED 18W DL BULB B-22', 'LED Emergency', 3, 3, 880, 20, 677.46],
  ['SSG-LED-EL-23W-B22', 'EMERGENCY AC LED 23W DL BULB B-22', 'LED Emergency', 3, 2, 1070, 20, 823.72],
  ['SSG-LED-BZY-5W-B22', 'BIZOY AC LED 5W DAYLIGHT BULB B22', 'Bizoy Series LED Bulb', 4, 12, 105, 14.5, 86.39],
  ['SSG-LED-BZY-7W-B22', 'BIZOY AC LED 7W DAYLIGHT BULB B22', 'Bizoy Series LED Bulb', 4, 12, 130, 14.5, 106.96],
  ['SSG-LED-BZY-9W-B22', 'BIZOY AC LED 9W DAYLIGHT BULB B22', 'Bizoy Series LED Bulb', 4, 12, 160, 14.5, 131.64],
  ['SSG-LED-BZY-12W-B22', 'BIZOY AC LED 12W DAYLIGHT BULB B22', 'Bizoy Series LED Bulb', 4, 12, 185, 14.5, 152.21],
  ['SSG-LED-BZY-15W-B22', 'BIZOY AC LED 15W DAYLIGHT BULB B22', 'Bizoy Series LED Bulb', 4, 12, 200, 14.5, 164.55],
  ['SSG-LED-BZY-18W-B22', 'BIZOY AC LED 18W DAYLIGHT BULB B22', 'Bizoy Series LED Bulb', 4, 12, 255, 14.5, 209.80],
  ['SSG-LED-BZY-20W-B22', 'BIZOY AC LED 20W DAYLIGHT BULB B22', 'Bizoy Series LED Bulb', 4, 12, 290, 14.5, 238.60],
];

// 4. SSG Power 5-Dec (134696-26120514223761)
const ssgPower2 = [
  ['SSG-MARBLE-2G', 'MARBLE TWO GANG ONE WAY SWITCH', 'GSS Marble', 8, 5, 300.5, 10, 262.33],
  ['SSG-MARBLE-4G', 'MARBLE FOUR GANG ONE WAY SWITCH', 'GSS Marble', 8, 5, 415.5, 10, 362.73],
  ['SSG-MARBLE-DP-NEON', 'MARBLE DP SWITCH WITH NEON', 'GSS Marble', 8, 5, 573.5, 10, 500.66],
  ['SSG-MARBLE-FANREG', 'MARBLE FAN REGULATOR WITH SWITCH', 'GSS Marble', 8, 5, 681.5, 10, 594.94],
  ['SSG-MARBLE-MSKT-23P', 'MARBLE 2 & 3 PIN MULISOCKET', 'GSS Marble', 8, 5, 473.5, 10, 413.36],
  ['SSG-KITO-2G', 'KITO TWO GANG ONE WAY SWITCH', 'GSS Kito', 8, 5, 242, 10, 211.26],
  ['SSG-KITO-4G', 'KITO FOUR GANG ONE WAY SWITCH', 'GSS Kito', 8, 5, 370, 10, 323.01],
  ['SSG-KITO-FANREG', 'KITO FAN REGULATOR WITH SWITCH', 'GSS Kito', 8, 5, 600, 10, 523.80],
  ['SSG-KITO-MSKT-23P', 'KITO 2&3-PIN MULTI SOCKET WITH SWITCH', 'GSS Kito', 8, 5, 461, 10, 402.45],
];

// 5. SSG Bright 7-Dec (716356-26120714253148) - DUE
const ssgBright2 = [
  ['SSG-GLS-100W-B22', '100W CLEAR B-22', 'GLS Bulb', 2, 60, 35, 10, 31.50],
  ['SSG-GLS-60W-B22', '60W CLEAR B-22', 'GLS Bulb', 2, 12, 32, 10, 28.80],
  ['SSG-FLOOD-DL-30W', 'LED FLOOD LIGHT DL 30W', 'LED Flood Light', 1, 1, 1400, 0, 1400],
  ['SSG-FLOOD-DL-50W', 'LED FLOOD LIGHT DL 50W', 'LED Flood Light', 1, 1, 2000, 0, 2000],
  ['SSG-FLOOD-DL-100W', 'LED FLOOD LIGHT DL 100W', 'LED Flood Light', 1, 1, 3300, 0, 3300],
  ['SSG-BRKT-TUBE-40W-4F', 'AC LED BRACKET TYPE TUBE 40W DL 4F', 'LED Bracket (Tube)', 12, 6, 745, 20, 596],
  ['SSG-BRKT-TUBE-65W-4F', 'AC LED BRACKET TYPE TUBE 65W DL 4F', 'LED Bracket (Tube)', 12, 2, 1140, 20, 912],
  ['SSG-LED-EYE-5W-B22', 'EYE SAFE LED BULB 05W DAYLIGHT B-22', 'LED Ledlux Eye Safe Bulb', 13, 12, 145, 10, 130.5],
  ['SSG-LED-EYE-7W-B22', 'EYE SAFE LED BULB 07W DAYLIGHT B-22', 'LED Ledlux Eye Safe Bulb', 13, 12, 175, 10, 157.5],
  ['SSG-LED-EYE-9W-B22', 'EYE SAFE LED BULB 09W DAYLIGHT B-22', 'LED Ledlux Eye Safe Bulb', 13, 12, 200, 10, 180],
  ['SSG-LED-EYE-12W-B22', 'EYE SAFE LED BULB 12W DAYLIGHT B-22', 'LED Ledlux Eye Safe Bulb', 13, 12, 230, 10, 207],
  ['SSG-LED-EYE-15W-B22', 'EYE SAFE LED BULB 15W DAYLIGHT B-22', 'LED Ledlux Eye Safe Bulb', 13, 12, 240, 10, 216],
  ['SSG-LED-EYE-18W-B22', 'EYE SAFE LED BULB 18W DAYLIGHT B-22', 'LED Ledlux Eye Safe Bulb', 13, 12, 300, 10, 270],
  ['SSG-TORCH-MINI', 'MINI TORCH LIGHT', 'Torch Light', 1, 5, 175, 0, 175],
  ['SSG-PANEL-7W-GLD-DL', 'LED DOWN PANEL DL ROUND 7W - GOLDEN', 'Decorative Down Panel', 14, 3, 245, 8, 225.4],
  ['SSG-PANEL-7W-GLD-WARM', 'LED DOWN PANEL WARM ROUND 7W - GOLDEN', 'Decorative Down Panel', 14, 3, 245, 8, 225.4],
  ['SSG-PANEL-7W-GLD-RED', 'LED DOWN PANEL RED ROUND 7W - GOLDEN', 'Decorative Down Panel', 14, 3, 245, 8, 225.4],
  ['SSG-PANEL-7W-GLD-GREEN', 'LED DOWN PANEL GREEN ROUND 7W - GOLDEN', 'Decorative Down Panel', 14, 3, 245, 8, 225.4],
  ['SSG-PANEL-7W-GLD-BLUE', 'LED DOWN PANEL BLUE ROUND 7W - GOLDEN', 'Decorative Down Panel', 14, 3, 245, 8, 225.4],
  ['SSG-MEGALUX-30W-B22', 'Super Star Mega Lux Max 30W B22', 'Super Star Mega Lux Max', 15, 2, 420, 8, 386.4],
  ['SSG-MEGALUX-40W-B22', 'Super Star Mega Lux Max 40W B22', 'Super Star Mega Lux Max', 15, 2, 559, 8, 514.28],
  ['SSG-MEGALUX-50W-B22', 'Super Star Mega Lux Max 50W B22', 'Super Star Mega Lux Max', 15, 2, 712, 8, 655.04],
];

// 6. SQ Cables (25/11/26 & 02.11.26)
const sqCables1 = [
  ['SQ-CBL-1.0RM', '1.0 RM (cable)', 'Cable', 'Coil', 2, 3825, 3167.60],
  ['SQ-CBL-1.3RM', '1.3 RM (cable)', 'Cable', 'Coil', 2, 4824, 3994.90],
  ['SQ-CBL-2.0RM', '2.0 RM (cable)', 'Cable', 'Coil', 2, 7313, 6056.12],
  ['SQ-CBL-14-76', '14/76 FT', 'Cable', 'Coil', 1, 2502, 2071.98],
  ['SQ-CBL-8-76', '8/76 FT', 'Cable', 'Coil', 1, 1805, 1494.78],
];
const sqCables2 = [
  ['SQ-FLX-12-76', 'Flexible 12/76 FT', 'Flexible Cable', 'Yard', 100, 43.25, 35.81],
  ['SQ-FLX-14-76', 'Flexible 14/76 FT', 'Flexible Cable', 'Yard', 100, 54.32, 44.98],
];

// Register all products
for (const [sku, name, subCat, , price] of sqMemoItems) {
  addProduct({ sku, name, subCat, brandId: 2, unit: 'Pcs', groupId: 1, listPrice: price, exactCost: price });
}
for (const [sku, name, subCat, gid, , price, , exact] of [...ssgPower1, ...ssgBright1, ...ssgPower2, ...ssgBright2]) {
  addProduct({ sku, name, subCat, brandId: 1, unit: 'Pcs', groupId: gid, listPrice: price, exactCost: exact });
}
for (const [sku, name, subCat, unit, , price, exact] of [...sqCables1, ...sqCables2]) {
  addProduct({ sku, name, subCat, brandId: 2, unit, groupId: 16, listPrice: price, exactCost: exact });
}

lines.push('INSERT INTO products (id, sub_category_id, brand_id, name_en, base_unit, discount_group_id) VALUES');
lines.push(
  products
    .map((p) => `  (${p.id}, ${p.subCatId}, ${p.brandId}, ${q(p.name)}, ${q(p.unit)}, ${p.groupId})`)
    .join(',\n') + ';'
);
lines.push('');

lines.push('INSERT INTO variants (id, product_id, name_en, sku, unit, cost_wac, last_purchase_cost, sale_price, reorder_qty, stock_qty) VALUES');
lines.push(
  products
    .map((p) => `  (${p.id}, ${p.id}, 'Standard', ${q(p.sku)}, ${q(p.unit)}, ${p.exactCost}, ${p.exactCost}, ${p.listPrice}, 2, 0)`)
    .join(',\n') + ';'
);
lines.push('');

// Helper to emit a purchase memo
let purId = 0;
function emitPurchase({ memoNo, supId, supName, date, subtotal, groupDisc, netAmt, ded1Label, ded1Amt, ded2Label, ded2Amt, finalPayable, factor, paid, due, items }) {
  purId++;
  lines.push(
    `INSERT INTO purchases (id, memo_no, supplier_id, supplier_name, date, subtotal, group_discount_total, net_amount, extra_deduction_1_label, extra_deduction_1_amount, extra_deduction_2_label, extra_deduction_2_amount, final_payable, allocation_factor, paid_amount, due_amount, account_id) VALUES (${purId}, ${q(memoNo)}, ${supId}, ${q(supName)}, ${q(date)}, ${subtotal}, ${groupDisc}, ${netAmt}, ${q(ded1Label)}, ${ded1Amt}, ${q(ded2Label)}, ${ded2Amt}, ${finalPayable}, ${factor}, ${paid}, ${due}, 1);`
  );
  for (const it of items) {
    const vid = variantMap.get(it.sku);
    const lineFinal = Number((it.qty * it.exactCost).toFixed(2));
    lines.push(
      `INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (${purId}, ${vid}, ${it.qty}, ${it.unitPrice}, ${it.discPct}, ${it.discAmt}, ${it.netVal}, ${it.exactCost}, ${lineFinal}, ${it.unitPrice});`
    );
    lines.push(`UPDATE variants SET stock_qty = stock_qty + ${it.qty}, cost_wac = ${it.exactCost}, last_purchase_cost = ${it.exactCost} WHERE id = ${vid};`);
    lines.push(`INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (${vid}, ${purId}, ${it.exactCost}, ${it.qty}, ${it.qty}, ${q(date)});`);
    lines.push(`INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (${vid}, ${q(date)}, 'purchase', ${it.qty}, ${it.exactCost}, 'purchase', ${purId}, ${q('Purchase ' + memoNo)});`);
  }
  lines.push('');
}

// Emit all 7 purchase memos (SQ Cables has 2)
emitPurchase({
  memoNo: '304343',
  supId: 3,
  supName: 'SQ Electric',
  date: '2026-11-25',
  subtotal: 66318.70,
  groupDisc: 0,
  netAmt: 66318.70,
  ded1Label: '',
  ded1Amt: 0,
  ded2Label: '',
  ded2Amt: 0,
  finalPayable: 66318.70,
  factor: 1,
  paid: 45000.00,
  due: 21318.70,
  items: sqMemoItems.map(([sku, , , qty, price]) => ({
    sku, qty, unitPrice: price, discPct: 0, discAmt: 0, netVal: Number((qty * price).toFixed(2)), exactCost: price
  })),
});

emitPurchase({
  memoNo: '134696-26112514154000',
  supId: 1,
  supName: 'SSG (Power)',
  date: '2026-11-25',
  subtotal: 34792.00,
  groupDisc: 3525.19,
  netAmt: 31266.81,
  ded1Label: 'Extra Deduction',
  ded1Amt: 936.80,
  ded2Label: '',
  ded2Amt: 0,
  finalPayable: 30330.01,
  factor: 0.970039,
  paid: 30330.01,
  due: 0,
  items: ssgPower1.map(([sku, , , , qty, price, discPct, exact]) => {
    const gross = qty * price;
    const discAmt = Number(((gross * discPct) / 100).toFixed(2));
    return { sku, qty, unitPrice: price, discPct, discAmt, netVal: Number((gross - discAmt).toFixed(2)), exactCost: exact };
  }),
});

emitPurchase({
  memoNo: '716363-26112114116682',
  supId: 2,
  supName: 'SSG (Bright)',
  date: '2026-11-26',
  subtotal: 33364.00,
  groupDisc: 5675.90,
  netAmt: 27688.10,
  ded1Label: 'GLS commission',
  ded1Amt: 220.00,
  ded2Label: '3%',
  ded2Amt: 824.00,
  finalPayable: 26644.10,
  factor: 0.962294,
  paid: 26644.10,
  due: 0,
  items: ssgBright1.map(([sku, , , , qty, price, discPct, exact]) => {
    const gross = qty * price;
    const discAmt = Number(((gross * discPct) / 100).toFixed(2));
    return { sku, qty, unitPrice: price, discPct, discAmt, netVal: Number((gross - discAmt).toFixed(2)), exactCost: exact };
  }),
});

emitPurchase({
  memoNo: '134696-26120514223761',
  supId: 1,
  supName: 'SSG (Power)',
  date: '2026-12-05',
  subtotal: 20587.50,
  groupDisc: 2058.75,
  netAmt: 18528.75,
  ded1Label: '3%',
  ded1Amt: 556.00,
  ded2Label: '',
  ded2Amt: 0,
  finalPayable: 17972.75,
  factor: 0.969993,
  paid: 17972.75,
  due: 0,
  items: ssgPower2.map(([sku, , , , qty, price, discPct, exact]) => {
    const gross = qty * price;
    const discAmt = Number(((gross * discPct) / 100).toFixed(2));
    return { sku, qty, unitPrice: price, discPct, discAmt, netVal: Number((gross - discAmt).toFixed(2)), exactCost: exact };
  }),
});

emitPurchase({
  memoNo: '716356-26120714253148',
  supId: 2,
  supName: 'SSG (Bright)',
  date: '2026-12-07',
  subtotal: 39346.00,
  groupDisc: 3710.96,
  netAmt: 35635.04,
  ded1Label: '',
  ded1Amt: 0,
  ded2Label: '',
  ded2Amt: 0,
  finalPayable: 35635.04,
  factor: 1,
  paid: 0,
  due: 35635.04,
  items: ssgBright2.map(([sku, , , , qty, price, discPct, exact]) => {
    const gross = qty * price;
    const discAmt = Number(((gross * discPct) / 100).toFixed(2));
    return { sku, qty, unitPrice: price, discPct, discAmt, netVal: Number((gross - discAmt).toFixed(2)), exactCost: exact };
  }),
});

emitPurchase({
  memoNo: 'SQ-CBL-251126',
  supId: 4,
  supName: 'SQ Cables',
  date: '2026-11-25',
  subtotal: 36231.00,
  groupDisc: 3623.10,
  netAmt: 32607.90,
  ded1Label: '8% less',
  ded1Amt: 2608.63,
  ded2Label: '',
  ded2Amt: 0,
  finalPayable: 30004.00,
  factor: 0.828131,
  paid: 30004.00,
  due: 0,
  items: sqCables1.map(([sku, , , , qty, price, exact]) => {
    const gross = qty * price;
    const discAmt = Number((gross * 0.10).toFixed(2));
    return { sku, qty, unitPrice: price, discPct: 10, discAmt, netVal: Number((gross - discAmt).toFixed(2)), exactCost: exact };
  }),
});

emitPurchase({
  memoNo: 'SQ-CBL-021126',
  supId: 4,
  supName: 'SQ Cables',
  date: '2026-11-02',
  subtotal: 9757.00,
  groupDisc: 975.70,
  netAmt: 8781.30,
  ded1Label: '8% extra',
  ded1Amt: 702.50,
  ded2Label: '',
  ded2Amt: 0,
  finalPayable: 8079.00,
  factor: 0.828021,
  paid: 8079.00,
  due: 0,
  items: sqCables2.map(([sku, , , , qty, price, exact]) => {
    const gross = qty * price;
    const discAmt = Number((gross * 0.10).toFixed(2));
    return { sku, qty, unitPrice: price, discPct: 10, discAmt, netVal: Number((gross - discAmt).toFixed(2)), exactCost: exact };
  }),
});

lines.push('PRAGMA foreign_keys = ON;');
fs.writeFileSync('seed_full.sql', lines.join('\n'), 'utf8');
console.log(`Generated seed_full.sql with ${products.length} products and ${purId} purchase memos.`);
