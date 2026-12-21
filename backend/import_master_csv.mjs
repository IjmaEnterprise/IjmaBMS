import fs from 'fs';

const csvText = fs.readFileSync('products_master.csv', 'utf8');

function parseCSV(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += c;
      }
    } else {
      if (c === '"') {
        inQuotes = true;
      } else if (c === ',') {
        row.push(field.trim());
        field = '';
      } else if (c === '\r') {
        if (text[i + 1] === '\n') i++;
        row.push(field.trim());
        if (row.some(x => x !== '')) rows.push(row);
        row = [];
        field = '';
      } else if (c === '\n') {
        row.push(field.trim());
        if (row.some(x => x !== '')) rows.push(row);
        row = [];
        field = '';
      } else {
        field += c;
      }
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field.trim());
    if (row.some(x => x !== '')) rows.push(row);
  }
  return rows;
}

const rows = parseCSV(csvText);
const headers = rows[0];
const data = rows.slice(1).map(r => {
  const obj = {};
  headers.forEach((h, i) => obj[h] = r[i] ?? '');
  return obj;
});

function esc(val) {
  if (val === null || val === undefined) return 'NULL';
  return "'" + String(val).replace(/'/g, "''") + "'";
}

function parsePct(str) {
  if (!str) return 0;
  const m = String(str).match(/([\d.]+)\s*%/);
  return m ? parseFloat(m[1]) : 0;
}

function parseNum(str) {
  if (!str) return 0;
  const cleaned = String(str).replace(/,/g, '').trim();
  const n = parseFloat(cleaned);
  return isNaN(n) ? 0 : n;
}

const sql = [];
sql.push('-- Clean existing product, stock, and transaction data (preserve users, settings, accounts)');
sql.push('DELETE FROM sale_items;');
sql.push('DELETE FROM sales;');
sql.push('DELETE FROM stock_batches;');
sql.push('DELETE FROM stock_moves;');
sql.push('DELETE FROM purchase_items;');
sql.push('DELETE FROM purchases;');
sql.push('DELETE FROM account_transactions;');
sql.push('DELETE FROM variants;');
sql.push('DELETE FROM products;');
sql.push('DELETE FROM discount_groups;');
sql.push('DELETE FROM brands;');
sql.push('DELETE FROM sub_categories;');
sql.push('DELETE FROM main_categories;');
sql.push('DELETE FROM suppliers;');
sql.push('');

// Maps
const mainCats = new Map();
const subCats = new Map();
const brands = new Map();
const discGroups = new Map();
const suppliers = new Map();

let mainCatId = 1;
let subCatId = 1;
let brandId = 1;
let discGroupId = 1;
let supplierId = 1;
let productId = 1;
let variantId = 1;

const supplierProducts = new Map();

for (const row of data) {
  const supplierName = row['Source Tab'] || 'Unknown Supplier';
  const catName = row['Category'] || 'Uncategorized';
  const subCatName = row['Subcategory'] || 'General';
  const prodName = row['Product Name'];
  if (!prodName) continue;

  let unit = row['Unit'] || 'Pcs';
  if (unit.toLowerCase() === 'unit') unit = 'Pcs';

  const purchasePrice = parseNum(row['Purchase Price BDT']);
  const listedNet = parseNum(row['Net Price After Listed Discount BDT']);
  const exactCost = parseNum(row['Exact Purchase Price BDT']) || listedNet || purchasePrice;
  const discPct = parsePct(row['Discount']);
  const discGroupName = row['Discount Group'] || '';

  if (!mainCats.has(catName)) {
    mainCats.set(catName, mainCatId++);
    sql.push(`INSERT INTO main_categories (id, name_en, name_bn) VALUES (${mainCats.get(catName)}, ${esc(catName)}, ${esc(catName)});`);
  }
  const mId = mainCats.get(catName);

  const subKey = `${mId}::${subCatName}`;
  if (!subCats.has(subKey)) {
    subCats.set(subKey, subCatId++);
    sql.push(`INSERT INTO sub_categories (id, main_category_id, name_en, name_bn) VALUES (${subCats.get(subKey)}, ${mId}, ${esc(subCatName)}, ${esc(subCatName)});`);
  }
  const sId = subCats.get(subKey);

  // Use Source Tab / Brand as brand
  const brandName = supplierName;
  if (!brands.has(brandName)) {
    brands.set(brandName, brandId++);
    sql.push(`INSERT INTO brands (id, name_en, name_bn, note) VALUES (${brands.get(brandName)}, ${esc(brandName)}, ${esc(brandName)}, 'Imported from master CSV');`);
  }
  const bId = brands.get(brandName);

  let dgId = null;
  if (discGroupName) {
    if (!discGroups.has(discGroupName)) {
      discGroups.set(discGroupName, discGroupId++);
      sql.push(`INSERT INTO discount_groups (id, name, percent, spec1_pct, spec2_pct) VALUES (${discGroups.get(discGroupName)}, ${esc(discGroupName)}, ${discPct}, 0, 0);`);
    }
    dgId = discGroups.get(discGroupName);
  }

  if (!suppliers.has(supplierName)) {
    suppliers.set(supplierName, supplierId++);
    sql.push(`INSERT INTO suppliers (id, name, shop, phone, address, opening_due, current_due) VALUES (${suppliers.get(supplierName)}, ${esc(supplierName)}, ${esc(supplierName)}, '', '', 0, 0);`);
    supplierProducts.set(supplierName, []);
  }
  const supId = suppliers.get(supplierName);

  const pId = productId++;
  const vId = variantId++;
  const sku = `SKU-${String(vId).padStart(4, '0')}`;
  const salePrice = +(exactCost * 1.15).toFixed(2); // Default 15% margin

  sql.push(`INSERT INTO products (id, sub_category_id, brand_id, name_en, base_unit, discount_group_id) VALUES (${pId}, ${sId}, ${bId}, ${esc(prodName)}, ${esc(unit)}, ${dgId === null ? 'NULL' : dgId});`);
  sql.push(`INSERT INTO variants (id, product_id, name_en, sku, unit, cost_wac, last_purchase_cost, sale_price, reorder_qty, stock_qty) VALUES (${vId}, ${pId}, 'Standard', ${esc(sku)}, ${esc(unit)}, ${exactCost}, ${exactCost}, ${salePrice}, 5, 1);`);

  supplierProducts.get(supplierName).push({
    vId,
    prodName,
    purchasePrice: purchasePrice || exactCost,
    discPct,
    exactCost,
    salePrice,
    supId
  });
}

sql.push('');
sql.push('-- Create one purchase memo per supplier');
let purId = 1;
const today = '2026-12-16';

for (const [supplierName, items] of supplierProducts.entries()) {
  const supId = suppliers.get(supplierName);
  const memoNo = `PUR-${String(purId).padStart(4, '0')}`;
  let subtotal = 0;
  let discTotal = 0;
  let netAmount = 0;

  for (const it of items) {
    const qty = 1;
    const gross = +(it.purchasePrice * qty).toFixed(2);
    const discAmt = +(gross - it.exactCost * qty).toFixed(2);
    subtotal += gross;
    discTotal += Math.max(0, discAmt);
    netAmount += +(it.exactCost * qty).toFixed(2);
  }
  subtotal = +subtotal.toFixed(2);
  discTotal = +discTotal.toFixed(2);
  netAmount = +netAmount.toFixed(2);

  sql.push(`INSERT INTO purchases (id, memo_no, supplier_id, supplier_name, date, subtotal, group_discount_total, net_amount, final_payable, allocation_factor, paid_amount, due_amount, account_id) VALUES (${purId}, ${esc(memoNo)}, ${supId}, ${esc(supplierName)}, ${esc(today)}, ${subtotal}, ${discTotal}, ${netAmount}, ${netAmount}, 1, 0, ${netAmount}, 1);`);

  for (const it of items) {
    const qty = 1;
    const gross = +(it.purchasePrice * qty).toFixed(2);
    const discAmt = +Math.max(0, gross - it.exactCost * qty).toFixed(2);
    sql.push(`INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (${purId}, ${it.vId}, ${qty}, ${it.purchasePrice}, ${it.discPct}, ${discAmt}, ${it.exactCost}, ${it.exactCost}, ${it.exactCost}, ${it.salePrice});`);
    sql.push(`INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (${it.vId}, ${purId}, ${it.exactCost}, ${qty}, ${qty}, ${esc(today)});`);
    sql.push(`INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (${it.vId}, ${esc(today)}, 'purchase', ${qty}, ${it.exactCost}, 'purchase', ${purId}, ${esc('Master CSV import: ' + memoNo)});`);
  }
  sql.push(`UPDATE suppliers SET current_due = ${netAmount} WHERE id = ${supId};`);
  purId++;
}

fs.writeFileSync('seed_master.sql', sql.join('\n'), 'utf8');
console.log(`Generated seed_master.sql: ${productId - 1} products, ${suppliers.size} suppliers, ${purId - 1} purchase memos, ${mainCats.size} categories, ${subCats.size} subcategories, ${discGroups.size} discount groups.`);
